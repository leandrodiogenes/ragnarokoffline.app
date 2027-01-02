/**
 * Contador de Loot (épico 51, #728-#732): inventário pequeno que conta o loot, com ou sem o Auto Caça.
 *
 * Plano: ro-source/docs/loot/PLANO.md. Prévia aprovada: ro-source/docs/loot/preview.html.
 * Servidor: módulo Midgard `loot` (third-party/midgard/.../loot.hpp), pela ponte @lootui:
 *   on 0|1 · off · get [0|1] · clear · pin <ids> · goal <id> <n> · hide <id> 0|1
 *   @@event loot {"d":[[id,qtd,monstro,origem,ordem,NPC un.,carta],...],"z":zeny,"s":inicio}
 * Fixados, metas, ocultados e a contagem são do personagem (no servidor). Tamanho, modo e opções visuais ficam no Preferences.
 *
 * Desempenho (DESEMPENHO.md): o servidor junta os itens em 1 s e só manda com o widget visível; cada evento compara a chave de
 * cada slot antes de mexer no DOM; a grade só é refeita quando muda o modo ou o tamanho. O único timer é o relógio da barra
 * (1 por minuto, só com o widget visível).
 * Instalado por scripts/mochila/loot_counter.py.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import MarketPrices from 'UI/Components/MarketPrices/MarketPrices.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import MobTooltip from 'UI/Components/Tooltips/MobTooltip.js';
import { mobName as tableName } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { searchItems } from 'Plugins/Ragnarok/PluginWindows.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import WindowPlace from 'UI/WindowPlace.js';
import WidgetSize from 'UI/WidgetSize.js';
import css from './LootCounter.css?raw';
import loadRetry, { RETRY_TEXT } from 'UI/Components/UiTheme/LoadRetry.js';

const CELL = 40, PAD = 6;
const LIM = { cmp: { c: [4, 16], r: [1, 10] }, exp: { c: [5, 16], r: [2, 14] } };
const prefs = Preferences.get('LootCounter', {
	open: false, mode: 'cmp', size: { cmp: { c: 6, r: 2 }, exp: { c: 8, r: 6 } }, x: null, y: null, up: false,
	order: 'recent', more: true, flash: true, cardsFirst: true, goalNotify: true, rw: 780, rh: 460,
}, 1.0);
const save = () => prefs.save();

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmt = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
const fmtN = n => n < 10000 ? String(n) : n < 1e6 ? (Math.floor(n / 100) / 10).toString().replace('.', ',') + 'k' : (Math.floor(n / 1e5) / 10).toString().replace('.', ',') + 'M';
function big(n) {
	n = Number(n) || 0;
	if (Math.abs(n) < 1e4) return fmt(n);
	const [d, u] = Math.abs(n) >= 1e9 ? [1e9, ' B'] : Math.abs(n) >= 1e6 ? [1e6, ' M'] : [1e3, ' k'];
	const v = n / d, f = Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2;
	return (Math.trunc(v * 10 ** f) / 10 ** f).toFixed(f).replace('.', ',') + u;
}
const fmtT = s => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h}h${String(m).padStart(2, '0')}` : `${m} min`; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const srvNames = new Map();
const mobName = id => { const n = tableName(id); return n.startsWith('Monstro #') ? srvNames.get(+id) || n : n; };

// ---------------------------------------------------------------- dados (do servidor)
/** Uma contagem: início (unix), zeny de monstro, itens por id. */
const blank = () => ({ s: Math.floor(Date.now() / 1000), z: 0, it: new Map(), now: Math.floor(Date.now() / 1000), at: Date.now() });
let cur = blank(), last = null;
let pins = [], goals = new Map(), hidden = new Set();
const info = new Map();   // id -> { npc, card } (também de fixados sem contagem)
let ask = null, loaded = false, subbed = null;
let subTries = 0, loadErr = false, subLater = 0;   // #947: nova tentativa e saída do "Carregando…"

function takeEntry(map, e) {
	const [id, n, mob, src, seq, npc, card] = e;
	map.set(id, { id, n, mob, src, seq, npc, card: !!card });
	info.set(id, { npc, card: !!card });
}
function takeSession(d) {
	const s = { s: d.s, z: d.z || 0, it: new Map(), now: d.now || Math.floor(Date.now() / 1000), at: Date.now() };
	for (const e of d.it || []) takeEntry(s.it, e);
	for (const [id, npc, card] of d.pi || []) info.set(id, { npc, card: !!card });
	for (const [k, v] of Object.entries(d.mn || {})) if (v) srvNames.set(+k, v);
	return s;
}
function takeOpts(d) {
	pins = (d.p || []).map(Number);
	goals = new Map((d.g || []).map(([id, n]) => [+id, +n]));
	hidden = new Set((d.h || []).map(Number));
}
/** Segundos desde o Limpar (relógio do servidor + o que passou aqui). */
const secs = (s = cur) => Math.max(0, s.now - s.s + (s === cur ? (Date.now() - s.at) / 1000 : 0));
const npcOf = id => info.get(id)?.npc || 0;
const isCard = id => !!info.get(id)?.card;
const npcTotal = (s = cur) => { let t = 0; for (const it of s.it.values()) t += it.n * it.npc; return t; };
const itemsTotal = (s = cur) => { let t = 0; for (const it of s.it.values()) t += it.n; return t; };

async function req(line, timeout = 8000) {
	if (!ask) throw new Error('sem ponte');
	const text = String(await ask('lootui', line, timeout)), cut = text.indexOf('|');
	const kind = cut < 0 ? text : text.slice(0, cut), body = cut < 0 ? '' : text.slice(cut + 1);
	if (kind !== 'ok') throw new Error(body || kind);
	return body && body[0] === '{' ? JSON.parse(body) : body;
}
function fail(e) { NotifyCenter.aviso({ icon: '🎒', title: 'Contador de Loot', text: String(e?.message || e || 'Sem resposta do servidor.') }); }

async function fetchAll() {
	try {
		const d = await req('get 0');
		cur = takeSession(d); takeOpts(d); loaded = true;
		MarketPrices.want([...cur.it.keys()]);
		subTries = 0; loadErr = false;
		rebuild(); drawReport();
	} catch { retrySub(); }
}
/** Fixados e ocultados deste personagem, para quem ordena itens como aqui (Modo descanso). Com o contador fechado a lista ainda não veio: pede uma vez. */
let pedindo = false;
export function escolhas() {
	if (!loaded && !pedindo && ask) {
		pedindo = true;
		req('get 0').then(d => { if (!loaded) { cur = takeSession(d); takeOpts(d); loaded = true; } }).catch(() => {}).finally(() => { pedindo = false; });
	}
	return { fixos: pins, ocultos: hidden };
}
/** O pedido falhou: tenta de novo em 4 s, 3 vezes; depois o widget diz e deixa clicar (#947). */
function retrySub() {
	subbed = null;
	clearTimeout(subLater);
	if (++subTries <= 3) { subLater = setTimeout(syncSub, 4000); return; }
	loadErr = true;
	rebuild();
}
/** Liga a contagem e, visível, os eventos. O client manda a cada mapa (o servidor esquece quem saiu). */
async function syncSub() {
	if (!ask) return;
	const want = visible() ? 1 : 0;
	if (subbed === want) return;
	subbed = want;
	try { await req(`on ${want}`); if (want) fetchAll(); else subTries = 0; } catch { retrySub(); }
}

// ---------------------------------------------------------------- ordem: fixados, (cartas), o resto pela ordem escolhida
let q = '';
function list() {
	const t = prefs.mode === 'exp' ? q.trim().toLowerCase() : '';
	const match = id => !t || String(id).includes(t) || itemName(id).toLowerCase().includes(t);
	const pinned = pins.filter(match).map(id => ({ id, n: cur.it.get(id)?.n || 0, pin: true }));
	const key = { recent: it => it.seq, qtd: it => it.n, valor: it => it.n * it.npc }[prefs.order] || (it => it.seq);
	const rest = [];
	for (const it of cur.it.values()) if (it.n > 0 && !pins.includes(it.id) && !hidden.has(it.id) && match(it.id)) rest.push(it);
	rest.sort((a, b) => (prefs.cardsFirst ? (b.card ? 1 : 0) - (a.card ? 1 : 0) : 0) || key(b) - key(a));
	return [...pinned, ...rest];
}

// ---------------------------------------------------------------- widget
const widget = new GUIComponent('LootCounter', css);
widget.render = () => '<div id="LootCounter" class="cmp" hidden></div>';
widget.needFocus = false;
const box = () => widget.getRoot()?.querySelector('#LootCounter');
const visible = () => !!prefs.open;
let slots = [], built = '', sbw = 0;
/** Slot preso ao item (id → elemento): a ordem "Recentes" move o elemento com um insertBefore, sem preencher de novo. */
let byId = new Map(), spare = [], moreEl = null;

function geom() {
	const z = prefs.size[prefs.mode], exp = prefs.mode === 'exp';
	return { c: z.c, r: z.r, w: z.c * CELL - 4 + PAD * 2 + (exp ? sbw - PAD : 0) + 2, gh: z.r * CELL - 4 + PAD * 2 };
}
const barOf = () => box()?.querySelector('.lb');
/** Tamanho em que o widget é desenhado (#1753): divide o que vai para dentro dele. O left/top do host é em pixels da tela, não se divide. */
const uiScale = () => { const h = widget._host; return h?.offsetWidth ? h.getBoundingClientRect().width / h.offsetWidth : 1; };

function barInner() {
	const exp = prefs.mode === 'exp';
	return `<span class="t" title="${esc(`Contador de Loot · arraste por aqui\nDesde o último Limpar: ${fmtT(secs())} · ${fmt(itemsTotal())} itens · ${fmt(npcTotal())} z no NPC (com Overcharge) · ${fmt(cur.z)} z de monstro.\nConta com ou sem o Auto Caça.`)}"><b>Loot</b><span class="m">${fmtT(secs())}</span><span class="z">${big(npcTotal() + cur.z)} z</span></span>
		<button data-a="mode" class="${exp ? 'on' : ''}" title="${exp ? 'Voltar à compacta' : 'Visão expandida (também por duplo clique na barra)'}">⤢</button>
		<button data-a="clear" title="Limpar: zera a contagem (os fixados ficam com 0). A de agora vai para a aba Última do relatório.">🧹</button>
		<button data-a="rep" title="Relatório completo (clique de novo fecha)">📋</button>
		<button data-a="opt" title="Opções">⋯</button>
		<button data-a="close" title="Fechar (abre de novo em Esc → Itens ou pelo atalho)">✕</button>`;
}
let clearArmed = null;
/** Barra: refeita inteira só ao trocar de modo ou desarmar o Limpar; no resto troca só o texto que mudou. */
function setBar(full) {
	const b = barOf();
	if (!b || clearArmed) return;
	if (full) { b.innerHTML = barInner(); return; }
	const m = b.querySelector('.m'), z = b.querySelector('.z'), tm = fmtT(secs()), zz = big(npcTotal() + cur.z) + ' z';
	if (m && m.textContent !== tm) m.textContent = tm;
	if (z && z.textContent !== zz) z.textContent = zz;
}

/** Monta a estrutura (só quando muda modo ou tamanho) e põe a barra no lugar. */
function rebuild(force) {
	const b = box();
	if (!widget.__active || !b) return;
	b.hidden = !visible();
	if (b.hidden) return;
	const exp = prefs.mode === 'exp', sig = [prefs.mode, prefs.size[prefs.mode].c, prefs.size[prefs.mode].r].join();
	const hr = widget._host.getBoundingClientRect(), bar0 = barOf()?.getBoundingClientRect().top, edge0 = anchorLeft ? hr.left : hr.right;
	if (force || sig !== built) {
		built = sig;
		b.className = (exp ? 'exp' : 'cmp') + (prefs.up ? ' up' : '');
		b.innerHTML = `<div class="lb">${barInner()}</div>
			${exp ? `<div class="tb"><label class="ui-search"><input data-q placeholder="Buscar nome ou ID" value="${esc(q)}"></label>
				<span class="ui-seg">${[['recent', 'Recentes', 'O último item que entrou fica logo depois dos fixados.'], ['qtd', 'Qtd', 'Maior quantidade primeiro.'], ['valor', 'Valor', 'Maior valor de venda ao NPC primeiro.']].map(([k, n, t]) => `<button class="${prefs.order === k ? 'on' : ''}" data-ord="${k}" title="${t}">${n}</button>`).join('')}</span></div>` : ''}
			<div class="gw"><div class="g"></div></div>
			<span class="rz rzl" data-rz="l" title="Redimensionar: colunas (anda de slot em slot)"></span><span class="rz rzr" data-rz="r" title="Redimensionar: colunas (anda de slot em slot)"></span><span class="rz rzv" data-rz="v" title="Redimensionar: linhas (anda de slot em slot)"></span><span class="rz rzc rzlv" data-rz="lv" title="Redimensionar: colunas e linhas (anda de slot em slot)"></span><span class="rz rzc rzrv" data-rz="rv" title="Redimensionar: colunas e linhas (anda de slot em slot)"></span>`;
		slots = []; byId = new Map(); spare = []; moreEl = null;
		if (drag?.kind === 'rz') b.querySelector(`[data-rz="${drag.side}"]`)?.classList.add('act');   // refeita no meio do arraste: a pega continua acesa
		const gw = b.querySelector('.gw');
		sbw = exp ? Math.max(0, gw.offsetWidth - gw.clientWidth) || 8 : 0;   // a barra de rolagem entra na conta: a grade fica exata
	}
	const g = geom();
	b.style.width = `${g.w}px`;
	b.querySelector('.gw').style.height = `${g.gh}px`;
	b.querySelector('.g').style.setProperty('--c', g.c);
	b.classList.toggle('up', !!prefs.up);
	fill();
	keepBar(bar0); keepEdge(edge0);
}

function slotNote(id) {
	const it = cur.it.get(id), n = it?.n || 0, g = goals.get(id), t = secs();
	return [`${fmt(n)} desde o Limpar${t > 60 && n ? ` · ${fmt(n / t * 3600)}/h` : ''}`, it?.mob ? `de ${mobName(it.mob)}` : '', npcOf(id) ? `NPC ${fmt(npcOf(id))} z` : '',
		pins.includes(id) ? 'fixado' : '', g ? `meta ${fmt(n)}/${fmt(g)}` : '', 'clique direito: opções'].filter(Boolean).join(' · ');
}
function fill(changed) {
	const b = box();
	if (!b || b.hidden) return;
	const g = geom(), exp = prefs.mode === 'exp', grid = b.querySelector('.g'), L = list(), cap = g.c * g.r;
	const n = exp ? Math.max(cap, Math.ceil(L.length / g.c) * g.c) : cap;
	const overflow = !exp && prefs.more && L.length > cap;
	const mk = () => { const e = document.createElement('span'); e.className = 'islot ls'; return e; };
	const want = [], seen = new Set();
	let free = 0;
	for (let i = 0; i < n; i++) {
		let s, key, cls = 'islot ls', it = null;
		if (overflow && i === cap - 1) {
			s = moreEl ||= mk();
			key = 'more' + (L.length - cap + 1); cls += ' more';
		} else if ((it = L[i])) {
			s = byId.get(it.id);
			if (!s) { s = mk(); byId.set(it.id, s); }
			seen.add(it.id);
			const goal = goals.get(it.id);
			cls += (it.pin ? ' pin' : '') + (it.n ? '' : ' zero') + (isCard(it.id) ? ' card' : '') + (goal ? ' goaled' + (it.n >= goal ? ' done' : '') : '');
			key = `${it.id}:${it.n}:${cls}:${goal || 0}`;
		} else {
			s = spare[free] || (spare[free] = mk());
			free++;
			key = 'empty'; cls += ' empty';
		}
		want.push(s);
		if (s._k === key) continue;   // nada mudou neste slot: não toca no DOM
		s._k = key; s.className = cls;
		if (!it) {
			s._id = 0; s.dataset.id = '';
			s.replaceChildren();
			if (cls.includes('more')) s.textContent = `+${L.length - cap + 1}`;
			delete s.__isItem; s.__isOpts = { info: false };   // vazio: sem tooltip nem detalhe; o clique direito vai para o fundo
			continue;
		}
		if (s._id !== it.id) {   // só na 1ª vez deste item: o elemento fica com ele
			s.replaceChildren(); s._id = it.id; s.dataset.id = it.id;
			ItemSlot.fill(s, { ITID: it.id, IsIdentified: 1 }, { count: 0, badges: false, note: () => slotNote(+s.dataset.id), menu: () => slotMenu(+s.dataset.id) });
		}
		let q1 = s.querySelector(':scope > b.lq');
		if (!q1) { q1 = document.createElement('b'); q1.className = 'lq'; s.append(q1); }
		const txt = fmtN(it.n);
		if (q1.textContent !== txt) q1.textContent = txt;
		const goal = goals.get(it.id);
		let gb = s.querySelector(':scope > .goal');
		if (goal) {
			if (!gb) { gb = document.createElement('span'); gb.className = 'goal'; gb.append(document.createElement('i')); s.append(gb); }
			gb.firstChild.style.width = `${Math.min(100, it.n / goal * 100)}%`;
		} else gb?.remove();
		// piscar sem forçar layout: alterna entre dois nomes de animação (o className acima já tirou o anterior)
		if (changed?.has?.(it.id) && prefs.flash) s.classList.add(s._h = s._h === 'hit' ? 'hit2' : 'hit');
	}
	// sai da grade o que não está mais na lista (item oculto, filtrado ou além da área); vazios a mais também
	for (const [id, el] of byId) if (!seen.has(id)) { el.remove(); byId.delete(id); }
	for (const el of spare.splice(free)) el.remove();
	if (!overflow && moreEl) { moreEl.remove(); moreEl = null; }
	// ordem: só move o que está fora do lugar (item que entrou em "Recentes" = um insertBefore)
	const kids = grid.children;
	for (let i = 0; i < want.length; i++) if (kids[i] !== want[i]) grid.insertBefore(want[i], kids[i] || null);
	while (kids.length > want.length) kids[kids.length - 1].remove();
	slots = want;
	let msg = b.querySelector('.empty-msg');
	const emptyText = loaded ? 'Nada ainda. Clique direito para fixar um item.' : loadErr ? RETRY_TEXT : 'Carregando…';
	if (!L.length && !msg) { b.querySelector('.gw').insertAdjacentHTML('beforeend', '<div class="empty-msg"></div>'); msg = b.querySelector('.empty-msg'); }
	if (L.length && msg) msg.remove();
	else if (msg) { if (msg.textContent !== emptyText) msg.textContent = emptyText; msg.style.cursor = loadErr && !loaded ? 'pointer' : ''; }
	setBar();
}

// ---------------------------------------------------------------- posição: barra parada, vira para cima ou para baixo
/** Distância (px de tela) do topo da janela até a barra: a âncora do WindowPlace fica no canto direito da barra. */
function barOffset() { const bar = barOf(); return bar ? bar.getBoundingClientRect().top - widget._host.getBoundingClientRect().top : 0; }
function keepBar(bar0) {
	const bar = barOf();
	if (!bar || !Number.isFinite(bar0)) return;
	const d = bar.getBoundingClientRect().top - bar0;
	if (Math.abs(d) >= 1) widget._host.style.top = `${widget._host.offsetTop - d}px`;
}
/** Borda que não anda ao mudar o tamanho: a direita (âncora do WindowPlace), ou a esquerda enquanto se puxa a borda direita. */
let anchorLeft = false;
function keepEdge(edge0) {
	const host = widget._host, rc = host.getBoundingClientRect(), d = (anchorLeft ? rc.left : rc.right) - edge0;
	if (!Number.isFinite(edge0) || Math.abs(d) < 1) return;
	host.style.left = `${host.offsetLeft - d}px`;
}
/** Arrastando: passou da metade da tela (24 px de folga), a grade vira para o outro lado da barra na hora (como o Resumo da Caça). */
let dragFlip = null;
function startDragWatch() {
	if (dragFlip || !barOf()) return;
	dragFlip = { off0: barOf().offsetTop, shift: 0, seen: false };
	requestAnimationFrame(dragWatch);
}
function dragWatch() {
	if (!dragFlip) return;
	if (!widget._cancelDrag) { if (dragFlip.seen) { endDragWatch(); return; } requestAnimationFrame(dragWatch); return; }
	dragFlip.seen = true;
	const b = box(), hd = barOf();
	if (b && hd) {
		const r = hd.getBoundingClientRect(), mid = r.top + r.height / 2, H = innerHeight;
		const want = prefs.up ? mid >= H / 2 - 24 : mid > H / 2 + 24;
		if (want !== !!prefs.up) {
			prefs.up = want;
			b.classList.toggle('up', want);
			dragFlip.shift = dragFlip.off0 - hd.offsetTop;
			b.style.transform = dragFlip.shift ? `translateY(${dragFlip.shift}px)` : '';
		}
	}
	requestAnimationFrame(dragWatch);
}
function endDragWatch() {
	if (!dragFlip) return;
	const b = box(), shift = dragFlip.shift;
	dragFlip = null;
	if (b) b.style.transform = '';
	if (shift) widget._host.style.top = `${widget._host.offsetTop + shift * uiScale()}px`;   // o translate é na medida do widget
	save();
}

// ---------------------------------------------------------------- arrastar fixados e redimensionar em saltos
let drag = null;
function onDown(e) {
	if (e.button !== 0) return;
	const t = e.target;
	if (t.closest('.rz')) {
		const z = prefs.size[prefs.mode], side = t.closest('.rz').dataset.rz;
		drag = { kind: 'rz', side, x: e.clientX, y: e.clientY, c: z.c, r: z.r };
		anchorLeft = side[0] === 'r';
		t.closest('.rz').classList.add('act');
		box().insertAdjacentHTML('beforeend', `<span class="dim">${z.c} × ${z.r}</span>`);
	} else if (t.closest('.ls.pin')) {
		const el = t.closest('.ls');
		drag = { kind: 'pin', x: e.clientX, y: e.clientY, id: +el.dataset.id, el, on: false };
		return;   // clique normal continua (tooltip); vira arraste só depois de 5 px
	} else if (t.closest('.ls.more')) { setMode('exp'); return; }
	else return;
	e.preventDefault(); e.stopPropagation();
}
function onMove(e) {
	if (!drag) return;
	const k = uiScale(), dx = (e.clientX - drag.x) / k, dy = (e.clientY - drag.y) / k;
	if (drag.kind === 'rz') {
		const L = LIM[prefs.mode], z = prefs.size[prefs.mode];
		// salto de slot (meio slot já pula). Laterais: colunas, a borda do outro lado fica parada.
		// Topo/base (o lado sem a barra): linhas, a barra fica parada. Cantos desse lado ("lv", "rv"): os dois.
		const sd = drag.side, h = sd[0] === 'l' ? -dx : sd[0] === 'r' ? dx : 0;
		const c = sd === 'v' ? drag.c : clamp(drag.c + Math.round(h / CELL), L.c[0], L.c[1]);
		const r = sd.includes('v') ? clamp(drag.r + Math.round((prefs.up ? -dy : dy) / CELL), L.r[0], L.r[1]) : drag.r;
		if (c !== z.c || r !== z.r) {
			z.c = c; z.r = r;
			const d = box().querySelector('.dim');
			rebuild();
			if (d && !d.isConnected) box().append(d);
		}
		const d = box().querySelector('.dim');
		if (d) d.textContent = `${z.c} × ${z.r}` + (prefs.mode === 'cmp' ? ` · ${z.c * z.r} slots` : ' visíveis');
	} else if (drag.kind === 'pin') {
		if (!drag.on && Math.hypot(dx, dy) > 5) { drag.on = true; drag.el.classList.add('lift'); }
		if (!drag.on) return;
		slots.forEach(s => s.classList.remove('drop-l'));
		const hit = widget.getRoot().elementFromPoint?.(e.clientX, e.clientY)?.closest('.ls.pin');
		if (hit && hit !== drag.el) hit.classList.add('drop-l');
	}
}
function onUp() {
	if (!drag) return;
	if (drag.kind === 'rz') {
		box()?.querySelector('.dim')?.remove();
		box()?.querySelectorAll('.rz.act').forEach(x => x.classList.remove('act'));
		anchorLeft = false;
		prefs.x = widget._host.offsetLeft; prefs.y = widget._host.offsetTop; save();
		WindowPlace.dragStop(widget, true, ...WindowPlace.screen());   // o canto direito pode ter andado: grava a âncora nova
	}
	if (drag.kind === 'pin' && drag.on) {
		drag.el.classList.remove('lift');
		const t = slots.find(s => s.classList.contains('drop-l'));
		slots.forEach(s => s.classList.remove('drop-l'));
		if (t) {
			const to = +t.dataset.id, next = pins.filter(x => x !== drag.id);
			next.splice(next.indexOf(to), 0, drag.id);
			setPins(next);
		}
	}
	drag = null;
}

/** Fundo da grade ou slot sem item também arrastam o widget (não a barra de rolagem da expandida, nem o "+N"). */
function gridBackground(el, ev) {
	const gw = el.closest?.('.gw');
	if (!gw || el.closest('.rz')) return false;
	const s = el.closest('.ls');
	if (s && (s.dataset.id || s.classList.contains('more'))) return false;
	if (el === gw && gw.scrollHeight > gw.clientHeight) {
		const r = gw.getBoundingClientRect(), k = r.width / (gw.offsetWidth || r.width);
		if (ev.clientX > r.left + (gw.clientLeft + gw.clientWidth) * k) return false;
	}
	return true;
}

// ---------------------------------------------------------------- ações
function setMode(m) {
	prefs.mode = m; save(); rebuild();
	WindowPlace.sizeChanged(widget);
	if (m === 'exp') box()?.querySelector('[data-q]')?.focus();
}
function setPins(next) {
	pins = next.slice(0, 24);
	fill();
	req(`pin ${pins.join(',')}`).catch(fail);
}
async function doClear() {
	try {
		last = cur;
		const d = await req('clear');
		cur = takeSession(d); takeOpts(d);
		setBar(true); fill(); drawReport();
	} catch (e) { fail(e); }
}
function slotMenu(id) {
	if (!id) return null;
	const pinned = pins.includes(id), pi = pins.indexOf(id), it = cur.it.get(id), g = goals.get(id);
	return [
		{ title: `${itemName(id)} · ${fmt(it?.n || 0)}×` },
		pinned ? { label: 'Desafixar', icon: '📌', action: () => setPins(pins.filter(x => x !== id)) }
			: { label: 'Fixar no início', icon: '📌', action: () => { hidden.delete(id); setPins([...pins, id]); } },
		pinned && { label: 'Mover para a esquerda', icon: '◀', disabled: pi === 0, action: () => { const p = [...pins]; [p[pi - 1], p[pi]] = [p[pi], p[pi - 1]]; setPins(p); } },
		pinned && { label: 'Mover para a direita', icon: '▶', disabled: pi === pins.length - 1, action: () => { const p = [...pins]; [p[pi + 1], p[pi]] = [p[pi], p[pi + 1]]; setPins(p); } },
		{ label: g ? `Meta: ${fmt(g)} (mudar…)` : 'Definir meta…', icon: '🎯', action: () => dialogs.open('goal', id) },
		!pinned && { label: 'Ocultar este item', icon: '🙈', hint: 'continua no relatório', action: () => setHidden(id, true) },
		'-',
		{ label: 'Ver no relatório', icon: '📋', action: () => report.show(id) },
		{ label: 'Informações do item', icon: 'ℹ', action: () => ItemSlot.showInfo({ ITID: id, IsIdentified: 1 }) },
		globalThis.__lootFiltro && { label: 'Filtro de Loot', icon: '⛔', submenu: globalThis.__lootFiltro.menu(id, undefined, isCard(id)) },   // épico 48 (#884)
		'-',
		{ label: 'Adicionar item fixo…', icon: '＋', action: () => dialogs.open('find') },
	];
}
function setHidden(id, on) {
	if (on) hidden.add(id); else hidden.delete(id);
	fill(); dialogs.redraw();
	req(`hide ${id} ${on ? 1 : 0}`).catch(fail);
}
function setGoal(id, n) {
	if (n > 0) { goals.set(id, n); if (!pins.includes(id)) setPins([...pins, id]); } else goals.delete(id);
	fill();
	req(`goal ${id} ${n > 0 ? n : 0}`).catch(fail);
}
function onClick(e) {
	const b = e.target.closest('button');
	if (!b) return;
	if (b.dataset.ord) { prefs.order = b.dataset.ord; save(); box().querySelectorAll('[data-ord]').forEach(x => x.classList.toggle('on', x === b)); fill(); return; }
	const a = b.dataset.a;
	if (a === 'mode') setMode(prefs.mode === 'exp' ? 'cmp' : 'exp');
	else if (a === 'clear') {
		if (!clearArmed) {   // segundo clique em 3 s confirma
			b.classList.add('arm'); b.textContent = 'Limpar?'; b.title = 'Clique de novo para confirmar';
			clearArmed = setTimeout(() => { clearArmed = null; setBar(true); }, 3000);
		} else { clearTimeout(clearArmed); clearArmed = null; setBar(true); doClear(); }
	} else if (a === 'rep') { if (report.__active) report.close(); else report.show(); }   // 📋 abre e fecha
	else if (a === 'opt') dialogs.open('opt');
	else if (a === 'close') toggleOpen(false);
}
function toggleOpen(on = !visible()) {
	prefs.open = on; save();
	if (!on) { dialogs.close(); }
	rebuild(true);
	syncSub();
	if (on) queueMicrotask(() => widget._fixPositionOverflow?.());
}

// ---------------------------------------------------------------- montagem
widget.init = function () {
	const root = this.getRoot();
	root.addEventListener('pointerdown', onDown);
	root.addEventListener('click', onClick);
	root.addEventListener('click', e => { if (loadErr && !loaded && e.target?.closest?.('.empty-msg')) { loadErr = false; subTries = 0; rebuild(); syncSub(); } });
	root.addEventListener('input', e => { if (e.target.matches?.('[data-q]')) { q = e.target.value; fill(); } });
	root.addEventListener('dblclick', e => { if (e.target.closest('.lb') && !e.target.closest('button')) setMode(prefs.mode === 'exp' ? 'cmp' : 'exp'); });
	// clique direito no fundo da grade ou em slot vazio: adicionar item fixo
	root.addEventListener('contextmenu', e => {
		if (!e.target.closest('.gw') || e.target.closest('.ls[data-id]:not([data-id=""])')) return;
		e.preventDefault();
		PopupMenu.open(e.clientX, e.clientY, () => [{ title: 'Contador de Loot' }, { label: 'Adicionar item fixo…', icon: '＋', action: () => dialogs.open('find') }, '-', ...WidgetSize.entries('LootCounter')]);
	});
	addEventListener('pointermove', onMove);
	addEventListener('pointerup', onUp);
	this.draggable('#LootCounter');
	this.placeCorner = 'tr';        // WindowPlace: âncora no canto direito da barra; crescer nunca move a barra
	this.placeCornerY = barOffset;
	this.placeSize = {   // #1362: cada tela lembra o modo, as colunas e linhas e o lado para onde a grade cresce
		get: () => ({ mode: prefs.mode, cmp: { c: prefs.size.cmp.c, r: prefs.size.cmp.r }, exp: { c: prefs.size.exp.c, r: prefs.size.exp.r }, up: !!prefs.up }),
		set: s => {
			prefs.mode = s.mode === 'exp' ? 'exp' : 'cmp';
			for (const k of ['cmp', 'exp']) {
				const z = prefs.size[k], L = LIM[k];
				prefs.size[k] = { c: clamp(Number(s[k]?.c) || z.c, ...L.c), r: clamp(Number(s[k]?.r) || z.r, ...L.r) };
			}
			prefs.up = !!s.up;
			save(); rebuild(true);
		},
	};
	this._fixPositionOverflow = function () {
		if (!this._host || !this._isDraggable) return;
		const W = innerWidth, H = innerHeight, host = this._host, S = WindowPlace.state;
		const known = S?.geral?.LootCounter || Object.values(S?.telas || {}).some(t => t.janelas?.LootCounter);
		if (!known && prefs.x == null) {   // 1ª vez: embaixo do Resumo da Caça, à direita
			const w0 = host.getBoundingClientRect().width;
			if (w0) host.style.left = `${Math.max(0, W - 200 - w0)}px`;
			host.style.top = `${Math.round(H * 0.3)}px`;
		}
		WindowPlace.place(this, W, H);
		// só a barra fica sempre ao alcance
		const r = host.getBoundingClientRect(), off = barOffset();
		let left = host.offsetLeft, top = host.offsetTop;
		if (r.right > W) left -= r.right - W;
		if (r.right < 80) left += 80 - r.right;
		const barTop = r.top + off, fix = Math.max(0, Math.min(H - 30, barTop)) - barTop;
		top += fix;
		host.style.left = `${left}px`; host.style.top = `${top}px`;
	};
	this.canStartDrag = ev => {
		if (drag) return false;
		const el = ev.composedPath?.()[0];
		if (!el) return true;
		const ok = (!!el.closest?.('.lb') && !el.closest('button')) || gridBackground(el, ev);
		if (ok) startDragWatch();
		return ok;
	};
	MobTooltip.delegate?.(root, '[data-mob]', n => +n.dataset.mob || null);
};
let clock = null;
widget.onAppend = function () {
	this._host.style.zIndex = '49';   // atrás de qualquer janela (elas começam em 50)
	this._host.style.left = `${prefs.x ?? Math.max(0, innerWidth - 480)}px`;
	this._host.style.top = `${prefs.y ?? 260}px`;
	subbed = null; built = ''; subTries = 0; loadErr = false;
	clearInterval(clock);
	clock = setInterval(() => { if (visible()) setBar(); }, 60000);
	clearTimeout(subLater);
	syncSub();   // na hora: a ponte segura o pedido feito no meio da troca de mapa (#947)
	rebuild(true);
	if (report.keepOpen && !report.__active) report.append();
};
widget.onRemove = () => { clearInterval(clock); drag = null; anchorLeft = false; endDragWatch(); };
/** Troca de personagem do grupo (#801): a contagem e os fixados são do personagem; limpa e pede os do novo na hora. */
widget.onTrocaPersonagem = function () {
	cur = blank(); last = null; pins = []; goals = new Map(); hidden = new Set(); loaded = false;
	subbed = null; built = ''; clearTimeout(subLater);
	if (this.__active) rebuild(true);
	drawReport();
	syncSub();
	if (!visible()) fetchAll();
};
widget.onDragStop = function () { endDragWatch(); prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; save(); };

/** `@@event loot {...}`: só os itens que mudaram (o servidor junta em 1 s). */
widget.serverEvent = function (text) {
	let d;
	try { d = JSON.parse(text); } catch { return; }
	if (d.s && d.s !== cur.s) return;   // contagem velha (Limpar em andamento)
	const changed = new Set();
	const newIds = [];
	for (const e of d.d || []) {
		const id = e[0], before = cur.it.get(id)?.n || 0;
		if (!cur.it.has(id)) newIds.push(id);
		takeEntry(cur.it, e);
		changed.add(id);
		const g = goals.get(id);
		if (g && before < g && e[1] >= g && prefs.goalNotify) {
			NotifyCenter.aviso({ icon: ItemSlot.img({ ITID: id, IsIdentified: 1 }), title: 'Meta batida', text: `${fmt(g)} ${itemName(id)}`, cls: 'rank' });
		}
	}
	if (d.z != null) cur.z = d.z;
	if (newIds.length) MarketPrices.want(newIds);
	fill(changed);
	if (report.__active) drawReport();
};
widget.setTransport = fn => { ask = fn; };
widget.toggleOpen = () => toggleOpen();

// ---------------------------------------------------------------- janelinhas: opções, busca de item fixo, meta
const dialogs = new GUIComponent('LootCounterDialog', `
:host{width:360px}
.ui-win .in{padding:10px 12px 12px;max-height:460px;overflow:auto;display:flex;flex-direction:column;gap:8px}
.ui-win .ui-seg{align-self:flex-start}
.small{font-size:calc(var(--ui-fs) - 2px);color:var(--ui-tx-3)}
.hidl{display:flex;flex-wrap:wrap;gap:4px}
.res{display:flex;flex-direction:column;gap:2px;max-height:300px;overflow:auto}
.res button{display:grid;grid-template-columns:28px 1fr auto;gap:8px;align-items:center;padding:3px 6px;border:0;border-radius:var(--ui-r-sm);background:none;
  color:var(--ui-tx);font:inherit;text-align:left;cursor:pointer}
.res button:hover{background:var(--ui-tile-h)}
.res button .id{color:var(--ui-tx-3);font-variant-numeric:tabular-nums}
.res button.pinned{opacity:.5;cursor:default}
.res .islot img{width:24px;height:24px}
.row{display:flex;gap:6px;justify-content:flex-end}`);
dialogs.render = () => '<div class="ui-win"><div class="ui-win-title"><span class="ui-title-text"></span><button class="ui-titlebtn ui-x" data-x title="Fechar (Esc)">×</button></div><div class="in"></div></div>';
dialogs.needFocus = true;
dialogs.placement = false;
dialogs.mode = 'opt';
dialogs.arg = 0;
dialogs.open = function (mode, arg = 0) {
	this.mode = mode; this.arg = arg;
	if (!this.__active) this.append();
	this.draw(true);
};
dialogs.close = function () { if (this.__active) this.remove(); };
dialogs.redraw = function () { if (this.__active && this.mode === 'opt') this.draw(); };
let findTimer = null;
function drawFind(r) {
	const input = r.querySelector('[data-f]'), res = r.querySelector('.res');
	const t = input.value.trim();
	const L = t ? searchItems(t, 40) : [];
	res.replaceChildren();
	if (!t) { res.innerHTML = '<div class="small">Digite o nome ou o ID do item.</div>'; return; }
	if (!L.length) { res.innerHTML = '<div class="small">Nada encontrado.</div>'; return; }
	for (const it of L) {
		const b = document.createElement('button'), on = pins.includes(it.id);
		b.dataset.id = it.id; if (on) b.className = 'pinned';
		b.append(ItemSlot.create({ ITID: it.id, IsIdentified: 1 }, { count: 0, tooltip: false, info: false }));
		const nm = document.createElement('span'); nm.textContent = it.name + (on ? ' · já fixado' : ''); b.append(nm);
		const id = document.createElement('span'); id.className = 'id'; id.textContent = `#${it.id}`; b.append(id);
		res.append(b);
	}
}
dialogs.draw = function (first) {
	if (!this.__active) return;
	const r = this.getRoot(), m = this.mode, id = this.arg;
	r.querySelector('.ui-title-text').textContent = m === 'find' ? 'Adicionar item fixo' : m === 'goal' ? 'Meta do item' : 'Opções do Contador de Loot';
	const inn = r.querySelector('.in');
	if (m === 'opt') {
		inn.innerHTML = `<div>Ordem depois dos fixados</div><span class="ui-seg">${[['recent', 'Recentes'], ['qtd', 'Quantidade'], ['valor', 'Valor no NPC']].map(([k, n]) => `<button class="${prefs.order === k ? 'on' : ''}" data-o="${k}">${n}</button>`).join('')}</span>
			<label class="ui-switch"><input type="checkbox" data-k="cardsFirst" ${prefs.cardsFirst ? 'checked' : ''}><i></i>Cartas logo depois dos fixados (em dourado)</label>
			<label class="ui-switch"><input type="checkbox" data-k="more" ${prefs.more ? 'checked' : ''}><i></i>Compacta: último slot mostra "+N" quando não cabe tudo</label>
			<label class="ui-switch"><input type="checkbox" data-k="flash" ${prefs.flash ? 'checked' : ''}><i></i>Piscar o slot que recebeu item</label>
			<label class="ui-switch"><input type="checkbox" data-k="goalNotify" ${prefs.goalNotify ? 'checked' : ''}><i></i>Aviso na Central de notificações ao bater uma meta</label>
			<div>Ocultados <span class="small">(continuam no relatório)</span></div>
			<div class="hidl">${[...hidden].map(h => `<button class="ui-chip" data-un="${h}" title="Mostrar de novo">${esc(itemName(h))} ✕</button>`).join('') || '<span class="small">Nenhum.</span>'}</div>
			<div class="small">Conta com ou sem o Auto Caça: drop, MVP, roubo e recompensa de Caçadas e Bounty. Caixa aberta, Kafra, Mercado, compra e troca não contam. Fixados, metas e ocultados são deste personagem. Mostrar e esconder também em Esc → Itens.</div>`;
	} else if (m === 'find') {
		if (first) {
			inn.innerHTML = `<label class="ui-search"><input data-f placeholder="Nome ou ID do item"></label><div class="res"></div>
				<div class="small">O item fica no início da grade mesmo sem nenhum coletado. Até 24 fixados.</div>`;
			drawFind(r);
			r.querySelector('[data-f]').focus();
		} else drawFind(r);
	} else if (m === 'goal') {
		inn.innerHTML = `<div><b>${esc(itemName(id))}</b> <span class="small">#${id}</span></div>
			<label class="ui-field">Avisar quando chegar a <input class="ui-input" data-g type="number" min="1" value="${goals.get(id) || 100}" style="width:110px"></label>
			<div class="small">Barra fina no pé do slot; ao chegar ela fica verde e aparece um aviso na Central de notificações. Meta em item não fixado também fixa o item.</div>
			<div class="row"><button class="ui-btn" data-gv="del">Tirar meta</button><button class="ui-btn pri" data-gv="ok">Salvar</button></div>`;
		r.querySelector('[data-g]').select();
	}
	if (first) {   // encostado no widget, do lado de fora
		const w = widget._host.getBoundingClientRect(), me = this._host;
		const left = w.left - 360 - 8 >= 6 ? w.left - 360 - 8 : Math.min(innerWidth - 366, w.right + 8);
		me.style.left = `${left}px`; me.style.top = `${clamp(w.top, 0, innerHeight - 380)}px`;
	}
};
dialogs.init = function () {
	const r = this.getRoot();
	this.draggable('.ui-win-title');
	r.addEventListener('keydown', e => { if (e.key === 'Enter' && this.mode === 'goal') r.querySelector('[data-gv="ok"]')?.click(); });
	r.addEventListener('input', e => {
		if (!e.target.matches?.('[data-f]')) return;
		clearTimeout(findTimer);
		findTimer = setTimeout(() => this.draw(), 150);   // espera parar de digitar
	});
	r.addEventListener('click', e => {
		if (e.target.closest('[data-x]')) { this.close(); return; }
		const b = e.target.closest('button');
		if (!b) return;
		if (b.dataset.o) { prefs.order = b.dataset.o; save(); rebuild(true); this.draw(); }
		else if (b.dataset.un) setHidden(+b.dataset.un, false);
		else if (b.dataset.id && this.mode === 'find' && !b.classList.contains('pinned')) {
			const id = +b.dataset.id;
			if (pins.length >= 24) { fail('Até 24 itens fixados.'); return; }
			hidden.delete(id); setPins([...pins, id]); this.draw();
		} else if (b.dataset.gv) {
			const n = +r.querySelector('[data-g]').value;
			setGoal(this.arg, b.dataset.gv === 'ok' ? Math.floor(n) : 0);
			this.close();
		}
	});
	r.addEventListener('change', e => { const k = e.target.dataset.k; if (k) { prefs[k] = e.target.checked; save(); fill(); } });
};
dialogs.onKeyDown = function (event) { if (event.key !== 'Escape') return true; this.close(); return false; };

// ---------------------------------------------------------------- relatório completo (a mesma tabela do "Drops da sessão")
const report = new GUIComponent('LootCounterRelatorio', `
.rep.ui-win{position:relative;display:flex;flex-direction:column;min-width:460px;min-height:220px}
.rep .tabs{padding:8px 12px 0}
.rep .in{flex:1;min-height:0;padding:8px 12px 12px;overflow:auto;overflow-anchor:none;display:flex;flex-direction:column;gap:8px}
.rep-foot{position:relative;min-height:30px;padding-right:22px}
.rep-foot .tot-txt{font-size:calc(var(--ui-fs) - 1px);color:var(--ui-tx-2)}
.rep-foot .tot-txt b{color:var(--ui-zeny)}
.small{font-size:calc(var(--ui-fs) - 2px);color:var(--ui-tx-3)}
.dim{color:var(--ui-tx-2)} .dim3{color:var(--ui-tx-3)}
.rep .rz{position:absolute;right:2px;bottom:2px;width:14px;height:14px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 50%,var(--ui-line-2) 50%,var(--ui-line-2) 60%,transparent 60%,transparent 70%,var(--ui-line-2) 70%,var(--ui-line-2) 80%,transparent 80%)}
.rep .ui-table{table-layout:fixed;width:100%}
.rep .ui-table th{cursor:pointer;white-space:nowrap}
.rep .ui-table th,.rep .ui-table td{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rep .ui-table td.ic{padding:2px 4px}
.rep tr.grp td{padding-top:8px;font-size:calc(var(--ui-fs) - 2px);font-weight:600;text-transform:uppercase;letter-spacing:.05em;color:var(--ui-sec-tx);border-bottom:1px solid var(--ui-line-2)}
.rep tr.cardrow td{background:color-mix(in srgb,var(--ui-gold) 12%,transparent)}
.rep tr.cardrow td:first-child{box-shadow:inset 3px 0 0 var(--ui-gold)}
.rep tr.focus td{background:var(--ui-ac-soft)}
.rep tr.tot td{border-top:2px solid var(--ui-line-2);padding-top:6px}
.rep .ui-tag{font-size:calc(var(--ui-fs) - 3px)}`);
report.render = () => `<div class="ui-win rep"><div class="ui-win-title"><span class="ui-title-text"></span><button class="ui-titlebtn ui-x" data-a="x" title="Fechar (Esc)">×</button></div>
	<div class="tabs"><span class="ui-seg"><button data-tab="0">Atual</button><button data-tab="1">Última</button></span></div>
	<div class="in"></div><div class="ui-win-foot rep-foot"><span class="tot-txt"></span><span class="grow"></span><span class="rz" title="Redimensionar"></span></div></div>`;
report.keepOpen = false;
let repTab = 0, repSort = 'npc', repFocus = 0;
report.show = function (focus = 0) {
	repFocus = focus; repTab = 0; this.keepOpen = true;
	if (!this.__active) this.append(); else this.focus?.();
	drawReport(true);
};
report.close = function () { this.keepOpen = false; if (this.__active) this.remove(); };
const ORIGEM = { 1: ['Drop', ''], 2: ['MVP', 'warn'], 4: ['Roubo', ''], 8: ['Recompensa', 'info'] };
const origem = src => { for (const b of [2, 4, 8, 1]) if (src & b) return ORIGEM[b]; return ORIGEM[1]; };
let lastErr = false;   // #1193: a falha não pede de novo sozinha (antes virava um laço de pedidos, com um aviso a cada 8 s)
async function loadLast() {
	lastErr = false;
	try { const d = await req('get 1'); last = takeSession(d); MarketPrices.want([...last.it.keys()]); } catch (e) { lastErr = true; fail(e); }
	drawReport();
}
function drawReport(first) {
	if (!report.__active) return;
	const r = report.getRoot(), s = repTab ? last : cur;
	r.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', +b.dataset.tab === repTab));
	r.querySelector('.ui-title-text').textContent = `Loot · ${s ? fmtT(secs(s)) : '…'}${repTab ? ' (Última)' : ''}`;
	const win = r.querySelector('.rep');
	win.style.width = `${prefs.rw}px`; win.style.height = `${prefs.rh}px`;
	const inn = r.querySelector('.in');
	if (!s) {
		const failed = repTab && lastErr;
		inn.innerHTML = `<div class="ui-empty"${failed ? ' style="cursor:pointer"' : ''}>${failed ? RETRY_TEXT : 'Carregando…'}</div>`;
		if (failed) inn.firstChild.onclick = () => { lastErr = false; drawReport(); };
		r.querySelector('.tot-txt').textContent = '';
		if (repTab && last === null && !lastErr) loadLast();
		return;
	}
	const t = secs(s), perH = n => (t > 60 ? big(n / t * 3600) : '—');
	const key = { npc: i => i.n * i.npc, qtd: i => i.n, mkt: i => i.n * (MarketPrices.price(i.id) || 0), nome: null }[repSort];
	const rows = [...s.it.values()].filter(i => i.n > 0);
	if (key) rows.sort((a, b) => key(b) - key(a)); else rows.sort((a, b) => itemName(a.id).localeCompare(itemName(b.id)));
	const cards = rows.filter(i => i.card), rest = rows.filter(i => !i.card);
	const row = i => {
		const [o, oc] = origem(i.src), mp = MarketPrices.price(i.id);
		const tags = (pins.includes(i.id) ? ' <span class="ui-tag">fixado</span>' : '') + (hidden.has(i.id) ? ' <span class="ui-tag">oculto</span>' : '');
		return `<tr class="${i.card ? 'cardrow' : ''}${repFocus === i.id ? ' focus' : ''}" data-row="${i.id}"><td class="ic"><span class="islot" data-slot="${i.id}"></span></td><td title="${esc(itemName(i.id))}">${esc(itemName(i.id))}${tags}</td>
			<td class="r">${fmt(i.n)}</td><td class="r">${perH(i.n)}</td><td class="dim" title="${esc(i.mob ? mobName(i.mob) : '')}"><span${i.mob > 0 ? ` data-mob="${i.mob}"` : ''}>${esc(i.mob ? mobName(i.mob) : '—')}</span></td>
			<td><span class="ui-tag ${oc}">${o}</span></td><td class="r">${i.npc ? fmt(i.npc) : '—'}</td><td class="r ${i.npc ? 'ui-zeny' : 'dim3'}">${i.npc ? fmt(i.n * i.npc) : '—'}</td><td class="r dim">${mp == null ? '…' : mp ? fmt(mp) : '—'}</td></tr>`;
	};
	const th = (k, n, cls = '') => `<th class="${cls}"${k ? ` data-s="${k}"` : ''}>${n}${repSort === k ? ' ▾' : ''}</th>`;
	const html = `<table class="ui-table"><colgroup><col style="width:40px"><col style="width:34%"><col style="width:56px"><col style="width:66px"><col style="width:20%"><col style="width:90px"><col style="width:72px"><col style="width:84px"><col style="width:86px"></colgroup>
		<thead><tr><th></th>${th('nome', 'Item')}${th('qtd', 'Qtd', 'r')}<th class="r">Por hora</th><th>De</th><th title="Só conta o que foi ganho: drop, MVP, roubo e recompensa">Origem</th><th class="r" title="Venda ao NPC por unidade, com Overcharge">NPC un.</th>${th('npc', 'A vender', 'r')}${th('mkt', 'Mercado un.', 'r')}</tr></thead><tbody>
		${cards.length ? `<tr class="grp"><td></td><td colspan="8">🃏 Cartas · ${cards.length}</td></tr>${cards.map(row).join('')}` : ''}
		<tr class="grp"><td></td><td colspan="8">Outros itens · ${rest.length}</td></tr>${rest.map(row).join('') || '<tr><td></td><td colspan="8" class="dim3">Nada ainda.</td></tr>'}
		<tr class="tot"><td></td><td colspan="6"><b>Total a vender no NPC</b></td><td class="r ui-zeny"><b>${fmt(npcTotal(s))}</b></td><td></td></tr></tbody></table>
		<div class="small">Conta com ou sem o Auto Caça: drop, MVP, roubo e recompensa. Caixa ou álbum aberto, Kafra, compra, troca e correio não contam. Ocultados aparecem aqui. O Mercado é só referência. O Limpar do widget zera só esta contagem, não o Resumo da Caça.</div>`;
	r.querySelector('.tot-txt').innerHTML = `${fmt(itemsTotal(s))} itens · NPC <b>${fmt(npcTotal(s))}</b> z · zeny de monstro <b>${fmt(s.z)}</b> z`;
	const top = inn.scrollTop;   // item novo não devolve a tabela ao topo
	inn.innerHTML = html;
	inn.scrollTop = top;
	inn.querySelectorAll('[data-slot]').forEach(el => { const id = +el.dataset.slot; ItemSlot.fill(el, { ITID: id, IsIdentified: 1 }, { count: 0, note: () => slotNote(id) }); });
	if (first && repFocus) inn.querySelector(`[data-row="${repFocus}"]`)?.scrollIntoView({ block: 'center' });
}
report.init = function () {
	const r = this.getRoot();
	MobTooltip.delegate?.(r, '[data-mob]', n => +n.dataset.mob || null);
	this._host.style.left = `${Math.max(0, Math.round((innerWidth - prefs.rw) / 2))}px`;
	this._host.style.top = '80px';
	this.draggable('.ui-win-title');
	let rz = null;
	r.addEventListener('click', e => {
		if (e.target.closest('[data-a="x"]')) { this.close(); return; }
		const tb = e.target.closest('[data-tab]');
		if (tb) { repTab = +tb.dataset.tab; repFocus = 0; drawReport(); return; }
		const s = e.target.closest('[data-s]');
		if (s) { repSort = s.dataset.s; drawReport(); }
	});
	r.addEventListener('pointerdown', e => { if (e.button === 0 && e.target.closest('.rz')) { rz = { x: e.clientX, y: e.clientY, w: prefs.rw, h: prefs.rh }; e.preventDefault(); e.stopPropagation(); } });
	addEventListener('pointermove', e => {
		if (!rz) return;
		prefs.rw = Math.max(460, Math.min(innerWidth - 20, rz.w + e.clientX - rz.x));
		prefs.rh = Math.max(220, Math.min(innerHeight - 20, rz.h + e.clientY - rz.y));
		const win = r.querySelector('.rep'); win.style.width = `${prefs.rw}px`; win.style.height = `${prefs.rh}px`;
	});
	addEventListener('pointerup', () => { if (rz) { rz = null; save(); } });
	MarketPrices.onChange?.(() => { if (this.__active) drawReport(); });
};
report.onAppend = () => drawReport(true);
report.onKeyDown = function (event) { if (event.key !== 'Escape') return true; this.close(); return false; };

// ---------------------------------------------------------------- Esc → Itens e atalho
(globalThis.__escTiles ||= []).push(() => ({
	id: 'loot', c: 'item', l: 'Contador de Loot', i: 'bag', kw: 'loot contador drops itens coletados pegos inventario widget fixar meta',
	note: visible() ? 'Ligado' : '', run: () => toggleOpen(),
}));
Hotkeys.register({ id: 'loot.toggle', label: 'Mostrar ou esconder o Contador de Loot', module: 'Contador de Loot', group: 'itens', run: () => toggleOpen() });

export const lootDialog = UIManager.addComponent(dialogs);
export const lootRelatorio = UIManager.addComponent(report);
export default UIManager.addComponent(widget);
