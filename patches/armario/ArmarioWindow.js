/**
 * Janela Armário de visuais (épico 69, #1288, #1289, #1292, #1293). Prévia aprovada: ro-source/docs/armario/preview.html.
 * A coleção e o que as outras telas usam ficam no Armario.js; as regras e o protocolo, no servidor (armario.hpp).
 *
 * - Vestir: provar é só na janela; "Usar este visual" grava no servidor e todos veem. Vale para qualquer personagem da conta, sem trocar para ele.
 * - Conjuntos e troca sozinha (cidade e caça) são do servidor: os membros do grupo trocam sem client.
 * - As miniaturas são o personagem do jogo (ItemVisual.thumb), desenhadas quando o cartão aparece; os cartões entram de 90 em 90.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import MonsterTable from 'DB/Monsters/MonsterTable.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemVisual from 'UI/Components/ItemVisual/ItemVisual.js';
import CaixasApi from 'UI/Components/CaixasWindow/CaixasApi.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { mapLabel } from 'UI/Components/Tooltips/MobTooltip.js';
import { drawChar, loadChar, makeChar } from 'UI/Components/LegadoWindow/CharSprite.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import Armario, { HIDDEN, ONLY_GEAR, PLACES, enc } from './Armario.js';
import html from './ArmarioWindow.html?raw';
import css from './ArmarioWindow.css?raw';

const win = new GUIComponent('ArmarioWindow', css);
win.render = () => html;

const HANGER = '<path d="M12 9V7.5a2 2 0 1 1 1.5-1.9M12 9l9 6.5a1.4 1.4 0 0 1-.8 2.5H3.8a1.4 1.4 0 0 1-.8-2.5z"/>';
const icon = new GUIComponent('ArmarioIcon', ':host{--ui-mod:#b98ad6;right:3px;top:173px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => `<button class="ui-hudbtn" title="Armário de visuais"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${HANGER}</svg></button>`;
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('ArmarioWindow', { x: 220, y: 80, w: 0, h: 0, hotkey: null, sort: 'name', only: false, scope: 'on' }, 1.0);
const save = () => prefs.save?.();

const PAGE = 90, FRAME = 120;
const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 22 12a13 13 0 0 1-2.6 3.4M6.6 6.6A13 13 0 0 0 2 12a10.6 10.6 0 0 0 14.2 5"/></svg>';
const NONE = [0, 0, 0, 0];

let keepOpen = false, keyControl = null, resizer = null, epoch = 0, busy = false;
let people = [];             // personagens da conta: { cid, name, job, lv, on: 0 fora | 1 no jogo | 2 você, sex, hair, hc, cc, body, eq[4], look[4], set, auto, city, hunt, where }
let mine = null;             // o que a conta tem agora: chave -> { n, extra, id }; null = ainda lendo
let cat = null;              // visuais com desenho no client
let tab = 'vestir', place = 0, show = 'have', query = '', setQuery = '', sel = null, editing = 0, dir = 0;
let who = 0, cur = [...NONE], saved = [...NONE];   // personagem sendo vestido; o que está provando e o que está gravado
let wanted = null;           // pedido de "Provar" que chegou antes de a janela ter os dados
let failed = '';

const root = () => win.getRoot();
const $ = s => root().querySelector(s);
const $$ = s => [...root().querySelectorAll(s)];
const fmt = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const collator = new Intl.Collator('pt-BR', { numeric: true });
const same = (a, b) => a.every((v, i) => v === b[i]);
const keyOf = (p, v) => `${p}.${v}`;
const D = () => Armario.data;
const has = key => !!D()?.have.has(key);
const person = cid => people.find(p => p.cid === cid);
const me = () => people.find(p => p.on === 2);
const target = () => person(who) || me();
const jobName = job => String(MonsterTable[job] || `Classe ${job}`);
const setById = id => (id === ONLY_GEAR ? { id: ONLY_GEAR, name: 'Só o equipamento', look: NONE } : D()?.sets.find(s => s.id === id));
/** Item que dá nome e ícone ao visual: o registrado, o que a conta tem, o desejado, ou o primeiro com aquele desenho. */
const itemOf = key => D()?.have.get(key) || mine?.get(key)?.id || D()?.wish.get(key) || cat?.get(key)?.ids[0] || 0;
const label = id => { const n = itemName(id); return n && !/^(unknown item|undefined)$/i.test(n) ? n : `Item #${id}`; };   // item que o client não tem no itemInfo
const nameOf = key => { const id = itemOf(key); return id ? label(id) : 'Visual sem item'; };
const toast = (text, kind = 'ok') => UiTheme.winToast(win, text, kind);
const set = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };
const put = (node, markup) => { if (node.__markup !== markup) { node.__markup = markup; node.innerHTML = markup; } };

// ---------------------------------------------------------------- dados
const row = r => ({ cid: r[0], name: r[1], job: r[2], lv: r[3], on: r[4], sex: r[5], hair: r[6], hc: r[7], cc: r[8], body: r[9], eq: r[10], look: r[11], set: r[12], auto: !!r[13], city: r[14], hunt: r[15], where: r[16] });
async function loadPeople() {
	people = (await Armario.ask('grupo')).g.map(row);
	if (!person(who)) who = me()?.cid || 0;
	const p = target(), clean = same(cur, saved);
	saved = p ? [...p.look] : [...NONE];
	if (clean) cur = [...saved];
}
async function refresh() {
	const mineNow = ++epoch;
	failed = '';
	try {
		await Armario.load();
		cat = await Armario.catalog();
		if (D().on) await loadPeople();
	} catch (error) { if (mineNow === epoch) failed = error.message; }
	if (mineNow !== epoch) return;
	if (wanted && D()?.on && !failed) { const w = wanted; wanted = null; pick(w.key, w.id); }
	draw();
	if (failed || !D()?.on) return;
	try { mine = await Armario.owned(); } catch (error) { if (mineNow === epoch) toast(error.message, 'bad'); }
	if (mineNow === epoch) { drawGrid(); drawFoot(); }
}
/** Visuais que a conta tem em algum item e ainda não registrou. */
const pending = () => (mine && cat ? [...mine.keys()].filter(k => cat.has(k) && !has(k)) : []);
async function act(fn, done) {
	if (busy) return false;
	busy = true;
	try { await fn(); if (done) toast(done); return true; } catch (error) { toast(error.message, 'bad'); return false; } finally { busy = false; }
}
async function afterWear() { await loadPeople(); draw(true); }

// ---------------------------------------------------------------- desenho dos personagens (o Entity do jogo, como na janela do Grupo)
const bodies = new Map();    // aparência -> { entity, ready, loading, retryAt, used }
const figures = new Map();   // canvas -> { p, opts }
let made = 0, lastFrame = 0, raf = 0;
const lookOf = (p, look) => ({ job: p.job, sex: p.sex, head: p.hair, headpalette: p.hc, bodypalette: p.cc, body: p.body, accessory2: look[0], accessory3: look[1], accessory: look[2], robe: look[3] });
/** O que aparece: escolha por cima do equipamento; escondido = nada. */
const seen = (p, look) => look.map((v, i) => (v === HIDDEN ? 0 : v || p.eq[i]));
function body(look) {
	const key = JSON.stringify(look);
	let b = bodies.get(key);
	if (!b) {
		if (bodies.size > 60) {   // muitas provas seguidas: solta as que não estão na tela
			const live = new Set([...figures.values()].map(f => f.p));
			for (const [k, x] of bodies) if (!live.has(x)) { bodies.delete(k); if (bodies.size <= 40) break; }
		}
		bodies.set(key, b = { entity: makeChar(look, `armario${made++}`), ready: false, loading: false, retryAt: 0 });
		loadBody(b);
	}
	return b;
}
function loadBody(b) {
	b.loading = true;
	loadChar(b.entity).then(ok => { b.ready = ok; b.retryAt = ok ? 0 : Date.now() + 2000; }).catch(() => { b.retryAt = Date.now() + 2000; }).finally(() => { b.loading = false; });
}
function animate() {
	raf = 0;
	if (!win.__active) return;
	const now = Date.now();
	if (now - lastFrame >= FRAME) {
		lastFrame = now;
		for (const [canvas, f] of figures) {
			if (!canvas.isConnected) { figures.delete(canvas); continue; }
			if (!canvas.offsetParent) continue;   // aba escondida
			if (f.p.ready) drawChar(canvas, f.p.entity, { action: 0, time: now, max: 2, ...f.opts?.() });
			else if (!f.p.loading && now >= f.p.retryAt) loadBody(f.p);
		}
	}
	raf = requestAnimationFrame(animate);
}
function figure(canvas, p, look, opts) {
	const f = figures.get(canvas), b = body(lookOf(p, look));
	if (f?.p !== b) figures.set(canvas, { p: b, opts });
	if (!raf && win.__active) raf = requestAnimationFrame(animate);
}

// ---------------------------------------------------------------- Vestir
const ALL_DIRS = [0, 1, 2, 3, 4, 5, 6, 7];
function drawMe() {
	const p = target();
	if (p) figure($('.am-me'), p, $('.am-gear').checked ? p.eq : seen(p, cur), () => ({ direction: dir, directions: ALL_DIRS }));
}
function slotHtml(id) { return `<span class="am-ico">${id ? `<span class="islot" data-slot="${id}"></span>` : ''}</span>`; }
const fillSlots = box => box.querySelectorAll('[data-slot]').forEach(s => { if (!s.__done) { s.__done = true; ItemSlot.fill(s, { ITID: +s.dataset.slot, IsIdentified: 1 }, { count: 0 }); } });
function drawLeft() {
	const p = target();
	put($('.am-who select'), people.map(x => `<option value="${x.cid}">${esc(x.name)}${x.on === 2 ? ' (você)' : ''} · ${esc(jobName(x.job))} ${x.lv}</option>`).join(''));
	$('.am-who select').value = String(p?.cid || '');
	const box = $('.am-places');
	put(box, PLACES.map(({ id, name }) => {
		const v = cur[id], key = keyOf(id, v), look = v > 0;
		return `<div class="am-place ${place === id ? 'on' : ''}" data-place="${id}">${slotHtml(look ? itemOf(key) : 0)}<span class="tx" style="min-width:0"><small>${name}</small><span class="nm ${v === HIDDEN ? 'hid' : look ? '' : 'eq'}" title="${look ? esc(nameOf(key)) : ''}">${v === HIDDEN ? 'Escondido' : look ? esc(nameOf(key)) : p?.eq[id] ? 'Do equipamento' : 'Nada equipado'}</span></span>
<button class="ui-iconbtn ${v === HIDDEN ? 'on' : ''}" data-hide="${id}" title="Esconder: não mostra nada neste lugar">${EYE}</button><button class="ui-iconbtn" data-gear="${id}" title="Voltar a mostrar o equipamento" ${v ? '' : 'disabled'}>↺</button></div>`;
	}).join(''));
	fillSlots(box);
	const dirty = !same(cur, saved), miss = cur.some((v, i) => v > 0 && !has(keyOf(i, v)));
	set($('.am-state'), dirty ? 'Provando' : 'Salvo');
	$('.am-state').className = `ui-tag am-state ${dirty ? 'warn' : 'ok'}`;
	$('.am-use').disabled = !p || !dirty || miss;
	$('.am-use').title = miss ? 'Você está provando um visual que ainda não está no Armário' : 'Todos passam a ver assim';
	$('.am-undo').disabled = !dirty;
	$('.am-keep').disabled = !p || miss;
	drawMe();
}

// grade: a lista do filtro é montada uma vez; os cartões entram de PAGE em PAGE e só mudam de classe depois
let list = [], shown = 0, watcher = null, stopPlay = null;
const names = new Map();     // chave -> nomes normalizados de todos os itens com aquele desenho (busca)
const namesOf = key => { let n = names.get(key); if (!n) names.set(key, n = norm((cat?.get(key)?.ids || [itemOf(key)]).map(id => itemName(id)).join('|'))); return n; };
function rows() {
	const here = key => +key.split('.')[0] === place, d = D();
	const keys = show === 'have' ? [...d.have.keys()].filter(here) : show === 'wish' ? [...d.wish.keys()].filter(here) : [...(cat?.values() || [])].filter(g => g.p === place && !d.have.has(g.key)).map(g => g.key);
	const q = norm(query.trim()), out = (q ? keys.filter(k => namesOf(k).includes(q)) : keys).map(k => ({ key: k, name: nameOf(k), n: mine?.get(k)?.n || 0 }));
	const byName = (a, b) => collator.compare(a.name, b.name);
	// em "Faltam", o que você já tem e pode registrar vem primeiro
	return out.sort(show === 'miss' ? (a, b) => (b.n > 0) - (a.n > 0) || (prefs.sort === 'own' ? b.n - a.n : 0) || byName(a, b) : prefs.sort === 'own' ? (a, b) => b.n - a.n || byName(a, b) : byName);
}
function card({ key, name }) {
	const c = document.createElement('div');
	c.dataset.key = key;
	c.title = name;
	c.innerHTML = `<canvas width="108" height="108"></canvas><span class="nm">${esc(name)}</span><span class="ui-tag mk"></span><button class="am-heart" data-wish="${key}"></button>`;
	paintCard(c);
	return c;
}
function paintCard(c) {
	const key = c.dataset.key, [p, v] = key.split('.').map(Number), have = has(key), using = saved[p] === v, wished = D().wish.has(key), own = mine?.has(key);
	c.className = `am-card ${have || own ? '' : 'miss'} ${cur[p] === v ? 'sel' : ''}`;
	const mark = c.querySelector('.mk'), heart = c.querySelector('.am-heart');
	set(mark, using ? 'Em uso' : !have && own ? 'Registrar' : '');
	mark.className = `ui-tag mk ${using ? 'ok' : 'ac'}`;
	heart.hidden = have;
	set(heart, wished ? '♥' : '♡');
	heart.classList.toggle('on', wished);
	heart.title = wished ? 'Tirar dos desejos' : 'Pôr nos desejos';
}
const thumbWho = () => { const p = target(); return p ? { job: p.job, sex: p.sex, head: p.hair, headpalette: p.hc, bodypalette: p.cc } : null; };
function more() {
	const grid = $('.am-grid'), next = list.slice(shown, shown + PAGE), box = document.createDocumentFragment();
	shown += next.length;
	const cards = next.map(card);
	box.append(...cards);
	grid.append(box);
	cards.forEach(c => watcher.observe(c));
}
function drawGrid(keep = false) {
	const d = D(), grid = $('.am-grid'), top = keep ? grid.scrollTop : 0, none = $('.am-none');
	stopPlay?.(); stopPlay = null;
	watcher?.disconnect();
	grid.replaceChildren();
	list = []; shown = 0;
	$('.am-sort').value = prefs.sort;
	$('.am-only').checked = prefs.only;
	$$('.am-show button').forEach(b => b.classList.toggle('on', b.dataset.show === show));
	const count = [0, 0, 0, 0];
	for (const key of d?.have.keys() || []) count[+key.split('.')[0]]++;
	put($('.am-seg'), PLACES.map(p => `<button data-place="${p.id}">${p.short}<span class="c">${d ? count[p.id] : ''}</span></button>`).join(''));
	$$('.am-seg button').forEach(b => b.classList.toggle('on', +b.dataset.place === place));
	const todo = pending().length;
	$('.am-reg').disabled = !todo;
	$('.am-reg').title = !mine ? 'Lendo a Mochila e a Kafra…' : todo ? `${todo} ${todo === 1 ? 'visual novo' : 'visuais novos'} na Mochila, no carrinho e na Kafra` : 'Tudo o que você tem já está registrado';
	if (failed || !d || !d.on) {
		put(none, failed ? `<b class="big">Não consegui abrir o Armário</b><span>${esc(failed)}</span><button class="ui-btn" data-act="retry">Tentar de novo</button>` : !d ? '<span class="ui-spinner"></span><span>Lendo o Armário…</span>' : '<b class="big">O Armário está desligado</b><span>Um GM liga em Opções.</span>');
		drawInfo();
		return;
	}
	if (!d.have.size && show === 'have') {
		put(none, !mine ? '<span class="ui-spinner"></span><span>Procurando visuais na Mochila e na Kafra…</span>'
			: todo ? `<b class="big">Seu armário está vazio</b><span>Encontrei ${todo} ${todo === 1 ? 'visual' : 'visuais'} nas peças da conta.<br>Registrar não gasta nem move nenhum item.</span><button class="ui-btn pri lg" data-act="reg">Registrar todos</button>`
				: '<b class="big">Seu armário está vazio</b><span>Consiga um chapéu ou uma capa e volte aqui para registrar o visual.</span>');
	} else {
		list = rows();
		put(none, list.length ? '' : `<span>${query.trim() ? 'Nenhum visual com esse nome.' : show === 'wish' ? 'Marque ♡ num visual em Faltam para ele aparecer aqui.' : show === 'have' ? 'Nenhum visual registrado neste lugar.' : 'Você já tem todos deste lugar!'}</span>`);
	}
	const whoNow = thumbWho();
	watcher = new IntersectionObserver(entries => {
		for (const e of entries) {
			if (!e.isIntersecting) continue;
			watcher.unobserve(e.target);
			const key = e.target.dataset.key;
			ItemVisual.thumb(itemOf(key), e.target.firstChild, { only: prefs.only, view: +key.split('.')[1], focus: true, max: 2, who: whoNow });
			if (e.target === grid.lastElementChild && shown < list.length) more();
		}
	}, { root: grid, rootMargin: '250px' });
	if (list.length) { more(); while (top && shown < list.length && grid.scrollHeight < top + grid.clientHeight) more(); }
	grid.scrollTop = top;
	drawInfo();
}
const markGrid = () => { $$('.am-card').forEach(paintCard); };

// onde conseguir: mapas do Atlas (com os bônus do personagem) e caixas; guardado enquanto o client está aberto
const sources = new Map();   // chave -> texto | Promise
let boxes = null;
async function findSource(key) {
	const ids = (cat?.get(key)?.ids || []).slice(0, 6), found = [];
	for (const id of ids) {
		try { for (const [map, n] of await Armario.call('atlasui', `item ${id}`)) found.push([map, n / 1000]); } catch { /* sem o Atlas: segue com as caixas */ }
	}
	if (found.length) {
		found.sort((a, b) => b[1] - a[1]);
		const [map, n] = found[0], other = new Set(found.map(f => f[0])).size - 1;
		return `Cai em ${mapLabel(map)} (${n < 0.01 ? '<0,01' : n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} a cada 100 abates)${other ? ` e em mais ${other} ${other === 1 ? 'mapa' : 'mapas'}` : ''}`;
	}
	try {
		const o = await (boxes ||= CaixasApi.origins()), titles = new Map(CaixasApi.boxes().map(b => [b.k, b.t])), from = new Set();
		for (const id of ids) { o.own(id).forEach(k => from.add(titles.get(k) || itemName(Number(k)))); o.game(id).filter(o.reach).forEach(b => from.add(itemName(b))); }
		if (from.size) return `Vem de: ${[...from].slice(0, 3).join(', ')}${from.size > 3 ? ` e mais ${from.size - 3}` : ''}`;
	} catch { boxes = null; }
	return 'Não cai de monstro nem de caixa conhecida; procure no Mercado';
}
function source(key, then) {
	const s = sources.get(key);
	if (typeof s === 'string') return s;
	if (!s) sources.set(key, findSource(key).then(text => { sources.set(key, text); }, () => { sources.delete(key); }));
	sources.get(key)?.then?.(() => { if (win.__active) then(); });
	return 'Procurando onde conseguir…';
}
function drawInfo() {
	const box = $('.am-info'), key = sel;
	if (!key || !D()?.on) { put(box, `${slotHtml(0)}<div class="tx"><span class="ui-muted">Clique num visual para provar.</span><small>Só você vê a prova. Os outros veem depois de "Usar este visual".</small><small>&nbsp;</small></div><span></span>`); return; }
	const id = itemOf(key), own = mine?.get(key), ids = cat?.get(key)?.ids || [], others = ids.filter(x => x !== id);
	const line = own ? `${fmt(own.n)} ${own.n > 1 ? 'cópias suas' : 'cópia sua'}${own.extra ? `, ${fmt(own.extra)} com refino, carta ou afixo` : ''}` : source(key, drawInfo);
	put(box, `${slotHtml(id)}<div class="tx"><span>${esc(nameOf(key))}</span><small>${others.length ? `Mesmo desenho de ${others.length} ${others.length > 1 ? 'outros itens' : 'outro item'}: ${esc([...new Set(others.map(label))].slice(0, 5).join(', '))}` : 'Só este item tem este desenho'}</small><small title="${esc(line)}">${esc(line)}</small></div>
<div class="bt"><button class="ui-btn" data-market="${id}">Mercado</button>${has(key) ? '<button class="ui-btn" disabled>No Armário</button>' : own ? `<button class="ui-btn pri" data-one="${key}">Registrar</button>` : `<button class="ui-btn" data-wish="${key}">${D().wish.has(key) ? 'Tirar dos desejos' : 'Pôr nos desejos'}</button>`}</div>`);
	fillSlots(box);
}
function drawFoot() {
	const have = D()?.have.size || 0, total = cat?.size || 0;
	set($('.am-total'), total ? `${fmt(have)} de ${fmt(total)} visuais` : '');
	$('.am-totbar').style.setProperty('--v', `${total ? Math.max(have ? 1 : 0, have / total * 100) : 0}%`);
}
/** Prova um visual no personagem escolhido (clique no cartão, "Provar" dos desejos e do menu do item). */
function pick(key, id = 0) {
	const [p, v] = key.split('.').map(Number);
	if (!cat?.has(key) && !has(key)) { toast('Este item não tem desenho no jogo.', 'warn'); return; }
	if (id && !itemOf(key)) return;
	tab = 'vestir'; place = p; sel = key; cur[p] = v;
	show = has(key) ? 'have' : 'miss'; query = ''; $('.am-search').value = '';
}

// ---------------------------------------------------------------- Conjuntos
const options = (value, first) => [...first, ...(D()?.sets || []).map(s => [s.id, s.name])].map(([v, t]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${esc(t)}</option>`).join('');
const autoOptions = value => options(value, [[0, 'Não trocar'], [ONLY_GEAR, 'Só o equipamento']]);
const setCards = new Map();   // id -> { node, control, sig }
function setCard(s) {
	let c = setCards.get(s.id);
	const sig = `${s.name}|${s.look}`;
	if (c?.sig === sig) return c;
	c?.control?.cancel?.();
	const node = document.createElement('div');
	node.className = 'ui-card am-set';
	node.innerHTML = `<canvas width="150" height="150"></canvas><b title="${esc(s.name)}">${esc(s.name)}</b><div class="r"><button class="am-setkey wide" title="Tecla para vestir este conjunto"></button><button class="am-setkeyclear">Limpar</button></div>
<div class="r"><button class="ui-btn wide" data-wear="${s.id}"></button><button class="ui-iconbtn" data-edit="${s.id}" title="Mudar este conjunto na aba Vestir">✎</button><button class="ui-iconbtn" data-del="${s.id}" title="Excluir">×</button></div>`;
	const h = keysOf.get(s.id);
	c = { node, sig, name: norm(s.name), control: h ? mountHotkeyControl({ root: root(), record: node.querySelector('.am-setkey'), clear: node.querySelector('.am-setkeyclear'), theme: 'dark', get: h.key, set: h.set, emptyLabel: 'sem tecla' }) : null };
	setCards.set(s.id, c);
	return c;
}
function drawSets() {
	const d = D(), p = me(), box = $('.am-sets');
	if (!d) return;
	$('.am-on').checked = !!p?.auto;
	$('.am-on').disabled = !p;
	for (const [name, field, where] of [['city', 'city', 1], ['hunt', 'hunt', 2]]) {
		const s = $(`[data-auto="${name}"]`);
		put(s, autoOptions(0)); s.value = String(p?.[field] || 0); s.disabled = !p;
		$(`[data-now="${where}"]`).classList.toggle('on', !!p?.auto && p.where === where);
	}
	for (const [id, c] of setCards) if (!d.sets.some(s => s.id === id)) { c.control?.cancel?.(); setCards.delete(id); }
	const q = norm(setQuery.trim()), nodes = [];
	for (const s of [...d.sets].sort((a, b) => collator.compare(a.name, b.name))) {
		const c = setCard(s);
		if (q && !c.name.includes(q)) continue;
		nodes.push(c.node);
		const using = p && same(p.look, s.look), wear = c.node.querySelector('[data-wear]');
		set(wear, using ? 'Em uso' : 'Usar');
		wear.disabled = !!using || !p;
		wear.classList.toggle('pri', !using);
		if (p) figure(c.node.querySelector('canvas'), p, seen(p, s.look));
	}
	if (!addCard) {
		addCard = document.createElement('div');
		addCard.className = 'ui-card am-set add';
		addCard.innerHTML = '<span></span><button class="ui-btn" data-act="vestir">Ir para Vestir</button>';
	}
	put(addCard.firstChild, q && !nodes.length ? 'Nenhum conjunto com esse nome.' : 'Monte um visual na aba Vestir<br>e salve como conjunto.');
	nodes.push(addCard);
	if (nodes.length !== box.children.length || nodes.some((n, i) => box.children[i] !== n)) box.replaceChildren(...nodes);
}
let addCard = null;

// uma tecla por conjunto, no hub de atalhos; vale com a janela fechada
const keysOf = new Map();   // id do conjunto -> handle do HotkeyHub
function syncKeys() {
	const sets = D()?.on ? D().sets : [];
	for (const [id, h] of keysOf) if (!sets.some(s => s.id === id)) { Hotkeys.unregister(h.id); keysOf.delete(id); }
	for (const s of sets) {
		if (keysOf.has(s.id)) continue;
		keysOf.set(s.id, Hotkeys.register({
			id: `armario.conjunto.${s.id}`, replace: true, module: 'Armário', group: 'personagem', label: () => `Vestir "${setById(s.id)?.name || 'conjunto'}"`,
			when: () => icon.__active && !!setById(s.id), run: () => wearByKey(s.id),
		}));
	}
}
async function wearByKey(id) {
	try { await Armario.ask(`vestir ${Session.GID} conj ${id}`); if (win.__active) afterWear().catch(() => {}); } catch (error) { UiTheme.winToast(win, error.message, 'bad'); }
}

// ---------------------------------------------------------------- Grupo
const members = () => people.filter(p => prefs.scope === 'all' || p.on);
const teamCards = new Map();
function memberCard(p) {
	let node = teamCards.get(p.cid);
	if (!node) {
		node = document.createElement('div');
		node.className = 'ui-card am-mem';
		node.innerHTML = `<canvas width="190" height="180"></canvas><div class="hd"><b></b><small></small></div>
<label class="f">Visual<span class="ui-select"><select data-m="set"></select></span></label><label class="ui-switch"><input type="checkbox" data-m="auto"><i></i>Trocar sozinho</label>
<label class="f">Cidade<span class="ui-select"><select data-m="city"></select></span></label><label class="f">Caça<span class="ui-select"><select data-m="hunt"></select></span></label>`;
		node.dataset.cid = p.cid;
		teamCards.set(p.cid, node);
	}
	const q = s => node.querySelector(s), custom = !setById(p.set) && p.look.some(Boolean);
	set(q('.hd b'), p.name);
	set(q('.hd small'), `${jobName(p.job)} ${p.lv} · ${p.on === 2 ? 'você' : p.on ? 'no jogo' : 'fora do jogo'}`);
	const s = q('[data-m="set"]');
	put(s, options(0, [...(custom ? [[-1, 'Escolhido à mão']] : []), [ONLY_GEAR, 'Só o equipamento']]));
	s.value = String(custom ? -1 : p.set || ONLY_GEAR);
	q('[data-m="auto"]').checked = p.auto;
	for (const f of ['city', 'hunt']) { put(q(`[data-m="${f}"]`), autoOptions(0)); q(`[data-m="${f}"]`).value = String(p[f] || 0); }
	figure(q('canvas'), p, seen(p, p.look));
	return node;
}
function drawTeam() {
	if (!D()) return;
	$$('.am-scope button').forEach(b => b.classList.toggle('on', b.dataset.scope === prefs.scope));
	const s = $('.am-uniform'), was = s.value;
	put(s, options(0, [[ONLY_GEAR, 'Só o equipamento']]));
	s.value = [...s.options].some(o => o.value === was) ? was : String(D().sets[0]?.id || ONLY_GEAR);
	const box = $('.am-team'), nodes = members().map(memberCard);
	$('.am-dress').disabled = $('.am-copy').disabled = !nodes.length;
	if (nodes.length !== box.children.length || nodes.some((n, i) => box.children[i] !== n)) box.replaceChildren(...nodes);
}

// ---------------------------------------------------------------- Coleção
function drawCollection() {
	const d = D();
	if (!d) return;
	const count = [0, 0, 0, 0], total = [0, 0, 0, 0];
	for (const key of d.have.keys()) count[+key.split('.')[0]]++;
	for (const g of cat?.values() || []) total[g.p]++;
	put($('.am-bars'), PLACES.map(p => `<div class="t">${p.name}<span>${fmt(count[p.id])} de ${fmt(total[p.id])}</span></div><div class="ui-progress" style="--v:${total[p.id] ? count[p.id] / total[p.id] * 100 : 0}%"><i></i></div>`).join(''));
	$('.am-wishon').checked = Armario.prefs.wish;
	const box = $('.am-wishes'), keys = [...d.wish.keys()].sort((a, b) => collator.compare(nameOf(a), nameOf(b)));
	const sig = keys.join();
	if (box.__sig !== sig) {
		box.__sig = sig;
		box.innerHTML = keys.length ? keys.map(k => `<div class="am-wish" data-row="${k}"><canvas width="58" height="58"></canvas><div class="tx" style="min-width:0"><span>${esc(nameOf(k))}</span><small></small></div><div class="bt"><button class="ui-btn sm" data-try="${k}">Provar</button><button class="ui-btn sm" data-market="${itemOf(k)}">Mercado</button><button class="ui-btn sm" data-wish="${k}">Tirar</button></div></div>`).join('')
			: '<div class="ui-empty">Marque ♡ num visual em Vestir → Faltam.</div>';
		box.querySelectorAll('.am-wish').forEach(r => { const k = r.dataset.row; r.__drawn = false; r.key = k; });
	}
	if (tab !== 'colecao') return;
	box.querySelectorAll('.am-wish').forEach(r => {
		const k = r.key;
		if (!r.__drawn) { r.__drawn = true; ItemVisual.thumb(itemOf(k), r.firstChild, { view: +k.split('.')[1], focus: true, max: 1 }); }
		set(r.querySelector('small'), `${PLACES[+k.split('.')[0]].name} · ${source(k, drawCollection)}`);
	});
}

// ---------------------------------------------------------------- tudo
function draw(keep = false) {
	if (!win.__active) return;
	$$('.am-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
	$$('.am-pane').forEach(p => p.classList.toggle('on', p.dataset.pane === tab));
	drawLeft();
	if (keep && list.length && shown) { markGrid(); drawInfo(); } else drawGrid(keep);
	drawFoot(); drawSets(); drawTeam(); drawCollection();
}
function goTab(t) { tab = t; draw(true); }
function choose(p, v) { cur[p] = v; drawLeft(); markGrid(); }

// ---------------------------------------------------------------- ações
async function registerAll() {
	const keys = pending(), n = keys.length;
	if (!n || busy) return;
	const items = keys.reduce((a, k) => a + mine.get(k).n, 0), cost = (D().preco || 0) * n;
	if (!await UiTheme.winConfirm(win, { title: `Registrar ${fmt(n)} ${n === 1 ? 'visual' : 'visuais'}?`, ok: 'Registrar',
		text: [`Eles vêm de ${fmt(items)} ${items === 1 ? 'peça' : 'peças'} da Mochila, do carrinho e da Kafra. Os itens continuam onde estão, com refino, cartas e afixos.`, `Custo: ${cost ? `${fmt(cost)} z` : 'grátis'}`] })) return;
	if (await act(() => Armario.register(keys), `${fmt(n)} ${n === 1 ? 'visual registrado' : 'visuais registrados'}. Nenhum item foi gasto.`)) { show = 'have'; draw(); }
}
async function registerOne(key) {
	const cost = D().preco || 0;
	if (cost && !await UiTheme.winConfirm(win, { title: 'Registrar este visual?', text: [nameOf(key), `Custo: ${fmt(cost)} z`], ok: 'Registrar' })) return;
	if (await act(() => Armario.register([key]), `${nameOf(key)}: visual registrado. O item continua com você.`)) draw(show !== 'miss' && show !== 'wish');
}
async function toggleWish(key) {
	const on = !D().wish.has(key);
	if (await act(() => Armario.wish(key, itemOf(key), on))) { if (show === 'wish') drawGrid(true); else markGrid(); drawInfo(); drawCollection(); }
}
async function use() {
	const p = target();
	if (!p || !await act(() => Armario.ask(`vestir ${p.cid} ${cur.join(' ')}`))) return;
	saved = [...cur];
	await afterWear().catch(() => {});
	toast(p.on === 2 ? 'Pronto. Todos já veem você assim.' : `Pronto. ${p.name} já aparece assim${p.on ? '' : ' quando entrar no jogo'}.`);
}
/** Conjunto num ou mais personagens; `cids` = lista. */
async function wearSet(id, cids, text) {
	if (cids.length && await act(() => Armario.ask(`vestir ${cids.join(',')} conj ${id}`), text)) await afterWear().catch(() => {});
}
async function setAuto(cids, p, text) {
	if (cids.length && await act(() => Armario.ask(`auto ${cids.join(',')} ${p.auto ? 1 : 0} ${p.city || 0} ${p.hunt || 0}`), text)) await afterWear().catch(() => {});
	else drawSets(), drawTeam();
}
const existing = name => D().sets.find(s => norm(s.name) === norm(name.trim()));
function saveNote() {
	const name = $('.am-name').value, old = existing(name), e = editing && setById(editing);
	set($('.am-savenote'), e && (!old || old.id === e.id) ? `Muda o conjunto "${e.name}". Quem está usando muda junto.` : old ? `Já existe um conjunto "${old.name}": ele será trocado por este.` : 'Vale para todos os personagens da conta.');
	$('.am-save').disabled = !name.trim();
}
function openSave() {
	const e = editing && setById(editing);
	if (!e) editing = 0;
	$('.am-name').value = e ? e.name : '';
	$('.am-savebox').hidden = false;
	saveNote();
	$('.am-name').focus({ preventScroll: true });
}
async function saveSet() {
	const name = $('.am-name').value.trim(), old = existing(name), id = old && old.id !== editing ? old.id : editing || old?.id || 0;
	if (!name) return;
	if (!await act(() => Armario.ask(`salvar ${id} ${enc(name)} ${cur.join(' ')}`), `Conjunto "${name}" salvo.`)) return;
	editing = 0;
	$('.am-savebox').hidden = true;
	await Armario.load().catch(() => {});
	await afterWear().catch(() => {});
}
async function delSet(id) {
	const s = setById(id);
	if (!s || !await UiTheme.winConfirm(win, { title: `Excluir "${s.name}"?`, text: 'Os visuais continuam no Armário, e quem está usando continua com a mesma aparência.', ok: 'Excluir', danger: true })) return;
	if (await act(() => Armario.ask(`excluir ${id}`), 'Conjunto excluído.')) { keysOf.get(id)?.set(null); if (editing === id) editing = 0; await Armario.load().catch(() => {}); await afterWear().catch(() => {}); }
}
function openOptions() {
	const d = D();
	$('.am-badge').checked = Armario.prefs.badge;
	$('.am-gm').hidden = !d?.gm;
	$('.am-enabled').checked = !!d?.on;
	$('.am-price').value = String(d?.preco || 0);
	$('.am-price').dispatchEvent(new Event('input', { bubbles: true }));
	$('.am-optbox').hidden = false;
}
async function saveOptions() {
	const d = D(), on = $('.am-enabled').checked, price = Number($('.am-price').value.replace(/\D/g, '')) || 0;
	Armario.setPref('badge', $('.am-badge').checked);
	const ok = await act(async () => {
		if (d?.gm && on !== d.on) await Armario.ask(`ligar ${on ? 1 : 0}`);
		if (d?.gm && price !== d.preco) await Armario.ask(`preco ${price}`);
	}, 'Opções salvas.');
	if (!ok) return;
	$('.am-optbox').hidden = true;
	if (d?.gm) refresh();
}

function onClick(event) {
	const b = event.target.closest('button, [data-key], .am-place');
	if (!b || b.disabled) return;
	const d = b.dataset;
	if (d.tab) goTab(d.tab);
	else if (d.act === 'vestir') goTab('vestir');
	else if (d.act === 'retry') { failed = ''; drawGrid(); refresh(); }
	else if (d.act === 'reg' || b.classList.contains('am-reg')) registerAll();
	else if (d.rot) { dir = (dir + +d.rot + 8) % 8; }
	else if (d.hide) choose(+d.hide, cur[d.hide] === HIDDEN ? 0 : HIDDEN);
	else if (d.gear) choose(+d.gear, 0);
	else if (d.place) { place = +d.place; drawLeft(); drawGrid(); }
	else if (d.show) { show = d.show; drawGrid(); }
	else if (d.wish) toggleWish(d.wish);
	else if (d.one) registerOne(d.one);
	else if (d.market) globalThis.__mercadoRapido?.openFor?.(+d.market);
	else if (d.try) { pick(d.try); draw(); }
	else if (d.key) { const [p, v] = d.key.split('.').map(Number); sel = d.key; choose(p, cur[p] === v ? 0 : v); drawInfo(); }
	else if (d.wear) { const p = me(); if (p) wearSet(+d.wear, [p.cid], `Usando "${setById(+d.wear)?.name}".`); }
	else if (d.edit) { const s = setById(+d.edit), p = me(); if (s && p) { who = p.cid; saved = [...p.look]; cur = [...s.look]; editing = s.id; tab = 'vestir'; draw(); toast(`Mude o visual e salve de novo o conjunto "${s.name}".`, 'info'); } }
	else if (d.del) delSet(+d.del);
	else if (d.scope) { prefs.scope = d.scope; save(); drawTeam(); }
	else if (d.close !== undefined) b.closest('.ui-dialog').hidden = true;
	else if (b.classList.contains('am-use')) use();
	else if (b.classList.contains('am-undo')) { cur = [...saved]; editing = 0; drawLeft(); markGrid(); }
	else if (b.classList.contains('am-keep')) openSave();
	else if (b.classList.contains('am-save')) saveSet();
	else if (b.classList.contains('am-opts')) openOptions();
	else if (b.classList.contains('am-optsave')) saveOptions();
	else if (b.classList.contains('am-help')) $('.am-helpbox').hidden = false;
	else if (b.classList.contains('am-close')) win.close();
	else if (b.classList.contains('am-dress')) { const id = +$('.am-uniform').value; wearSet(id, members().map(p => p.cid), `Todos com "${setById(id)?.name}".`); }
	else if (b.classList.contains('am-copy')) { const p = me(); if (p) setAuto(members().map(x => x.cid), { auto: true, city: p.city, hunt: p.hunt }, 'Todos trocam sozinhos como você.'); }
}
function onChange(event) {
	const n = event.target, p = me();
	if (n.closest('.am-who')) { who = +n.value; const t = target(); saved = [...t.look]; cur = [...saved]; editing = 0; draw(); }
	else if (n.classList.contains('am-gear')) drawMe();
	else if (n.classList.contains('am-sort')) { prefs.sort = n.value; save(); drawGrid(); }
	else if (n.classList.contains('am-only')) { prefs.only = n.checked; save(); drawGrid(true); }
	else if (n.classList.contains('am-wishon')) Armario.setPref('wish', n.checked);
	else if ((n.classList.contains('am-on') || n.dataset.auto) && p) setAuto([p.cid], { auto: $('.am-on').checked, city: +$('[data-auto="city"]').value, hunt: +$('[data-auto="hunt"]').value });
	else if (n.dataset.m) {
		const box = n.closest('.am-mem'), x = person(+box.dataset.cid), q = f => box.querySelector(`[data-m="${f}"]`);
		if (!x) return;
		if (n.dataset.m === 'set') { if (+n.value > 0) wearSet(+n.value, [x.cid], `${x.name}: "${setById(+n.value)?.name}".`); }
		else setAuto([x.cid], { auto: q('auto').checked, city: +q('city').value, hunt: +q('hunt').value });
	}
}

// ---------------------------------------------------------------- janela
win.setTransport = Armario.setTransport;
win.open = function () { keepOpen = true; if (!this.__active) this.append(); else this.focus?.(); refresh(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
/** "Provar" do menu do item e dos avisos: abre já com o visual no personagem. */
win.tryLook = function (key, id) {
	if (!key) return;
	if (this.__active && cat && D()?.on && people.length) { pick(key, id); draw(); this.focus?.(); return; }
	wanted = { key, id };
	this.open();
};
/** ExtensionBridge: "@@event armario mudou <cid>" (troca sozinha) e os avisos dos desejos. */
let later = null;
win.serverEvent = text => {
	Armario.serverEvent(text);
	if (!text.startsWith('mudou') || !win.__active) return;
	clearTimeout(later);
	later = setTimeout(() => { if (win.__active && !busy) loadPeople().then(() => draw(true)).catch(() => {}); }, 400);
};
win.init = function () {
	const r = this.getRoot();
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.am-title');
	r.addEventListener('click', onClick);
	r.addEventListener('change', onChange);
	r.addEventListener('keydown', event => {
		if (!event.target.matches('input, select') || event.key === 'Escape') return;
		event.stopPropagation();
		if (event.key === 'Enter' && event.target.classList.contains('am-name') && !$('.am-save').disabled) saveSet();
	});
	let typing = null;
	$('.am-search').addEventListener('input', event => { query = event.target.value; clearTimeout(typing); typing = setTimeout(() => { if (win.__active) drawGrid(); }, 150); });
	$('.am-setsearch').addEventListener('input', event => { setQuery = event.target.value; drawSets(); });
	$('.am-name').addEventListener('input', saveNote);
	UiTheme.numMask($('.am-price'), { min: 0, max: 1000000000 });
	// girar arrastando
	const stage = $('.am-stage');
	let drag = null;
	stage.addEventListener('pointerdown', event => { if (!event.target.closest('button')) { drag = { x: event.clientX, d: dir }; stage.setPointerCapture(event.pointerId); } });
	stage.addEventListener('pointermove', event => { if (drag) dir = ((drag.d - Math.round((event.clientX - drag.x) / 34)) % 8 + 8) % 8; });
	for (const end of ['pointerup', 'pointercancel']) stage.addEventListener(end, () => { drag = null; });
	// chapéus e capas animados se mexem com o mouse em cima
	const grid = $('.am-grid');
	let over = null;
	grid.addEventListener('mouseover', event => {
		const c = event.target.closest('.am-card');
		if (c === over) return;
		over = c; stopPlay?.(); stopPlay = c ? ItemVisual.thumbPlay(c.firstChild) : null;
	});
	grid.addEventListener('mouseleave', () => { over = null; stopPlay?.(); stopPlay = null; });
	resizer = WinResize.attach(win, { box: () => $('#ArmarioWindow'), prefs, min: { w: 980, h: 680 }, onResize: fitStage });
	keyControl = mountHotkeyControl({ root: r, record: $('.am-key'), clear: $('.am-key-clear'), theme: 'dark', get: hotkey.key, set: hotkey.set });
	window.addEventListener('ro-drops', () => { sources.clear(); boxes = null; });
};
function fitStage() {
	const stage = $('.am-stage'), canvas = $('.am-me');
	if (!stage?.clientWidth || (canvas.width === stage.clientWidth && canvas.height === stage.clientHeight)) return;
	canvas.width = stage.clientWidth; canvas.height = stage.clientHeight;
}
win.onAppend = function () { resizer?.apply(); draw(); fitStage(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const open = $$('.ui-dialog').find(d => !d.hidden);
	if (open) open.hidden = true; else this.close();
	return false;
};
win.onRemove = function () {
	stopPlay?.(); stopPlay = null;
	watcher?.disconnect();
	if (raf) cancelAnimationFrame(raf);
	raf = 0;
	keyControl?.cancel?.();
	$$('.ui-dialog').forEach(d => { d.hidden = true; });
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; save();
};
/** Troca de personagem do grupo (#801): a coleção é a mesma; muda quem é "você". */
win.onTrocaPersonagem = function () { who = 0; cur = [...NONE]; saved = [...NONE]; editing = 0; if (this.__active) refresh(); };

icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
icon.onAppend = function () { Armario.start(); if (keepOpen && !win.__active) win.append(); };
Armario.onChange(syncKeys);
globalThis.__armarioWindow = win;
export const armarioIcon = UIManager.addComponent(icon);
const hotkey = Hotkeys.register({
	id: 'armario.open', label: 'Abrir o Armário de visuais', module: 'Armário', group: 'midgard', icon: armarioIcon,
	legacy: { prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});

export default UIManager.addComponent(win);
