/**
 * UI/Components/StatusIcons/BuffBar.js — a barra de buffs do jogo, à direita da tela, com duas melhorias (épico 87):
 *
 * 1. Seis espaços fixos no alto, de Cozinha e Alquimia (#1428): o vazio também aparece, e cada um mostra quanto falta. Clicar abre os itens da
 *    mochila e da Kafra que servem naquele espaço, para usar dali; o que só há na Kafra sai de lá e é usado na hora (`@cozui estoque` e `usar`,
 *    #1645). O estado vem do CozinhaMesa, não dos ícones; os ícones nossos saem do meio dos outros.
 * 2. Tooltip que explica (#1429): nome, tempo, quanto o efeito muda em você agora (medido pelo servidor, `@statui efeito`) e o que ele faz, na
 *    descrição em português da habilidade e no nível ativo. O efeito ruim tem moldura vermelha.
 * 3. Efeito que o jogo esconde ganha ícone e texto nossos: a cabeça de orc (#1740).
 *
 * 4. Os ícones param em cima do botão Atalhos (ou da grade sempre aberta) e continuam na coluna ao lado (#1757).
 * 5. Três lugares (#1761), escolhidos em Esc → Barra de atalhos ou no botão direito: na lateral, como sempre; presa em cima da barra de atalhos (embaixo
 *    dela, se ela estiver na metade de cima da tela); ou solta, deitada ou em pé, que se arrasta com a barra destravada. Fora da lateral quem põe cada
 *    ícone é o `arruma()`, pela conta do HotBarMath.js, e o tempo aparece embaixo. A configuração é a do HotBar.js, uma por tamanho de tela.
 *
 * O StatusIcons continua sendo o do jogo: o instalador (scripts/mochila/buffs.py) só lhe dá o `reserved` (altura guardada no alto da primeira
 * coluna), o `floor` (até onde os ícones descem), o `place` (quem põe os ícones fora da lateral) e o número do ícone em cada elemento. Caixa do tooltip: HoverCard. Contas: AtributosConta (as mesmas da comparação de presets).
 */
import DB from 'DB/DBManager.js';
import StatusTable from 'DB/Status/StatusInfo.js';
import Renderer from 'Renderer/Renderer.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { addCss, createTip, footer, section, sk } from 'UI/Components/Tooltips/HoverCard.js';
import { colorNodes, ink, reflow, textOf } from 'UI/Components/Tooltips/SkillTooltip.js';
import { BASE, TRAITS, build, compareTabs } from 'UI/Components/AtributosWindow/AtributosConta.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import Mesa, { SLOT, SLOTS } from 'UI/Components/CozinhaWindow/CozinhaMesa.js';
import { EFFECT as COZINHA } from 'UI/Components/CozinhaWindow/CozinhaDados.js';
import { EFFECT as ALQUIMIA } from 'UI/Components/AlquimiaWindow/AlquimiaDados.js';
import HudButtonDock from 'UI/Components/HudButtonDock/HudButtonDock.js';
import HotBar from 'UI/Components/ShortCut/HotBar.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import { B, dentro, lugarBuff, ordena, passoBuff } from 'UI/Components/ShortCut/HotBarMath.js';
import WidgetSize from 'UI/WidgetSize.js';
import { anchorOf, placeOf } from 'UI/WindowPlaceMath.js';
import StatusIcons from './StatusIcons.js';
import css from './BuffBar.css?raw';

const ORDER = [1, 2, 3, 5, 6, 4], STEP = 36, GAP = 10;
const FIRST = 22911, LAST = 22916;   // ícones dos espaços no servidor (mesa.cpp)
const OWN = new Set([22917]);         // cabeça de orc: nome e texto do StatusInfo (buffs.py), não os da habilidade
const LOW = 5 * 60000;               // falta pouco: a cor muda
/** Figura do espaço vazio. */
const DRAW = {
	1: '<path d="M4 14h16a8 5 0 0 1-16 0zM7 10c0-2 2-2 2-4M12 10c0-2 2-2 2-4"/>',
	2: '<path d="M7 5h10l-1.5 14h-7zM8 10h8M14 5l2-3"/>',
	3: '<path d="M5 12h14l-2 8H7zM6 12a6 6 0 0 1 12 0M12 6V3"/>',
	4: '<path d="M10 3h4M11 3v6l-5 9a2 2 0 0 0 2 3h8a2 2 0 0 0 2-3l-5-9V3M8 15h8"/>',
	5: '<path d="M4 10c0-7 16-7 16 0zM4 14h16M5 14v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"/>',
	6: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>',
};
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const figure = slot => { const t = el('template'); t.innerHTML = `<svg viewBox="0 0 24 24">${DRAW[slot]}</svg>`; return t.content.firstChild; };
const plain = id => ({ ITID: id, IsIdentified: 1 });
const nameOf = id => itemName(plain(id));
const effectOf = id => (ALQUIMIA[id] || COZINHA[id] || '').replace(/ por 60 min$/, '');
const fmt = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
/** Rótulo de quatro letras no máximo: cabe no ícone. */
const short = ms => ms >= 60000 ? `${Math.ceil(ms / 60000)}m` : `${Math.max(1, Math.ceil(ms / 1000))}s`;
const long = ms => { const s = Math.max(0, Math.round(ms / 1000)), m = Math.floor(s / 60), h = Math.floor(m / 60); return h ? `${h} h ${m % 60} min` : m ? `${m} min ${s % 60} s` : `${s} s`; };
const alchemy = slot => slot === 4 || slot === 6;
const place = slot => alchemy(slot) ? 'Alquimia' : 'Cozinha';
const openWindow = slot => (alchemy(slot) ? globalThis.__alquimiaWindow : globalThis.__cozinhaWindow)?.open();

// ---------------------------------------------------------------- espaços fixos
let box = null, clock = 0, liveTime = null;   // liveTime = { node, text() } do tooltip aberto
const seats = new Map();   // espaço -> { root, art, time, pie, item }
function mount() {
	const root = StatusIcons.getRoot();
	if (!box) {
		root.append(Object.assign(document.createElement('style'), { textContent: css }));
		box = el('div', 'bb');
		ORDER.forEach((slot, k) => {
			const b = el('button', 'bb-seat'), art = el('span', 'art'), pie = el('span', 'bb-pie'), time = el('span', 'time');
			b.dataset.seat = slot;
			b.style.top = `${k * STEP}px`;
			b.append(art, pie, time);
			box.append(b);
			seats.set(slot, { root: b, art, pie, time, item: -1 });
			b.addEventListener('click', () => { b.blur(); menu(slot, b, onde(b)); });   // sem foco: Espaço e Enter continuam do jogo
		});
		const line = el('i', 'bb-line');
		line.style.top = `${ORDER.length * STEP}px`;
		box.append(line);
		// O clique no ícone é da interface: o personagem não anda.
		for (const name of ['mousedown', 'mouseup']) box.addEventListener(name, event => event.stopImmediatePropagation());
		StatusIcons._host?.setAttribute('data-ui-touch', '');
		arrastavel(root);
		// Botão direito: o menu do widget abre à direita do ícone, e não no cursor; na borda da tela, à esquerda (#1921).
		root.addEventListener('contextmenu', e => {
			const n = e.target.closest('[data-seat], .state');
			if (!n) return;
			e.preventDefault();
			if (StatusIcons._cancelDrag) return;
			tip.hide();
			const r = n.getBoundingClientRect();
			WidgetSize.menu('StatusIcons', r.right + 6, r.top, { flip: r.left - 6 });
		});
		tip.delegate(root, '[data-seat], .state[data-icon]', n => n.dataset.seat ? `seat:${n.dataset.seat}` : Number(n.dataset.icon));
	}
	if (box.parentNode !== root) root.append(box);
	arruma();
	draw();
}
function draw() {
	if (!box) return;
	for (const [slot, s] of seats) {
		const now = Mesa.active(slot), item = now?.item || 0;
		if (s.item !== item) {
			s.item = item;
			s.root.classList.toggle('on', !!item);
			if (item) { const img = ItemSlot.img(plain(item)); s.art.replaceChildren(img); } else s.art.replaceChildren(figure(slot));
		}
		const left = now ? now.end - Date.now() : 0, text = now ? short(left) : '';
		if (s.time.textContent !== text) s.time.textContent = text;
		s.root.classList.toggle('low', !!now && left < LOW);
		const deg = now ? Math.round((1 - Math.min(1, left / now.total)) * 64) * 360 / 64 : 0;
		if (s.deg !== deg) { s.deg = deg; s.pie.style.setProperty('--deg', `${deg}deg`); }
	}
	tempos();
	if (liveTime?.node.isConnected) liveTime.node.textContent = liveTime.text();
}

// ---------------------------------------------------------------- mochila e Kafra
let ask = null;
StatusIcons.setTransport = fn => { ask = fn; };
/** Pedido ao servidor: o texto depois de "ok|", ou erro com o motivo. */
async function call(name, line, timeout = 8000) {
	if (!ask) throw Error('Sem ligação com o servidor.');
	const text = String(await ask(name, line, timeout)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1));
	return text.slice(cut + 1);
}
const FRESH = 5000;          // passar o mouse e clicar logo depois pergunta uma vez só
const stored = new Map();    // espaço -> { at, n: Map(item -> quantos na Kafra), busy, error, job }
/** Lê a Kafra para este espaço, se a última leitura é velha. Nunca falha: o motivo fica em `error`. */
function readKafra(slot) {
	const had = stored.get(slot);
	if (had?.job) return had.job;
	if (had && Date.now() - had.at < FRESH) return Promise.resolve(had);
	const got = { at: 0, n: had?.n || null, busy: false, error: '' };
	const ids = Object.keys(SLOT).filter(id => SLOT[id] === slot);
	got.job = call('cozui', `estoque ${ids.join(',')}`).then(text => {
		const { k, b } = JSON.parse(text);
		got.n = new Map(Object.entries(k).map(([id, pages]) => [Number(id), pages.reduce((n, [, q]) => n + q, 0)]));
		got.busy = !!b;
	}).catch(error => { got.n = null; got.error = error.message || 'Sem resposta.'; }).then(() => { got.job = null; got.at = Date.now(); return got; });
	stored.set(slot, got);
	return got.job;
}
/** O que serve para este espaço: [{ id, bag, kafra }]. Primeiro o que já está ativo, depois o que há na mochila. */
function ready(slot) {
	const sum = new Map(), now = Mesa.active(slot)?.item;
	const of = id => { if (!sum.has(id)) sum.set(id, { id, bag: 0, kafra: 0 }); return sum.get(id); };
	for (const it of Inventory.getUI?.()?.list || []) if (SLOT[it.ITID] === slot) of(it.ITID).bag += it.count || 1;
	for (const [id, n] of stored.get(slot)?.n || []) if (n > 0) of(id).kafra = n;
	return [...sum.values()].sort((a, b) => (b.id === now) - (a.id === now) || !!b.bag - !!a.bag || nameOf(a.id).localeCompare(nameOf(b.id)));
}
const amounts = s => [s.bag && `Mochila ×${fmt(s.bag)}`, s.kafra && `Kafra ×${fmt(s.kafra)}`].filter(Boolean).join(' · ');
let using = false;
async function fromKafra(slot, id) {
	if (using) return;
	using = true;
	try { await call('cozui', `usar ${id}`); } catch (error) {
		const icon = el('span');
		icon.append(ItemSlot.img(plain(id)));
		NotifyCenter.aviso({ icon, title: `${nameOf(id)}: não foi usado`, text: error.message || 'O servidor não respondeu.' });
	}
	using = false;
	stored.delete(slot);
}
/** O da mochila de agora (com o menu aberto o bot pode ter comido o que estava na lista); sem ele, o da Kafra. */
function use(slot, id) {
	const ui = Inventory.getUI?.(), item = ui?.list.find(it => it.ITID === id);
	if (item) ui.useItem(item); else fromKafra(slot, id);
}
let asked = 0;   // só o último clique abre o menu
/** `at` = { x, y, bottom } (#1749): abre ali, e não à esquerda do espaço; a barra do Grupo usa no personagem que você joga. */
async function menu(slot, seat, at = null) {
	tip.hide();
	const dono = seat.dataset.mesa ? `[data-mesa="${seat.dataset.mesa}"]` : `[data-seat="${slot}"]`;
	if (PopupMenu.fechou(dono)) return;   // o clique no espaço com o menu aberto só fecha (#1921)
	const turn = ++asked, wait = readKafra(slot);
	// A lista abre completa, para nada pular depois; se a Kafra demorar, abre com o que há na mochila.
	seat.classList.add('wait');
	const kafra = await Promise.race([wait, new Promise(ok => setTimeout(ok, 1500))]);
	seat.classList.remove('wait');
	if (turn !== asked || !seat.isConnected) return;
	const rect = seat.getBoundingClientRect(), now = Mesa.active(slot), list = ready(slot);
	const note = !kafra ? 'A Kafra demorou a responder: pode faltar item' : kafra.error ? 'Não deu para ver a Kafra: só a mochila' : kafra.busy ? 'Kafra ocupada: pode faltar item' : '';
	PopupMenu.open(at?.x ?? 0, at?.y ?? rect.top, [
		{ title: now ? `${SLOTS[slot]}: ${nameOf(now.item)}, faltam ${long(now.end - Date.now())}` : `${SLOTS[slot]}: espaço livre` },
		...list.map(s => ({ label: `${now ? s.id === now.item ? 'Renovar' : 'Trocar por' : 'Usar'} ${nameOf(s.id)}`, item: s.id, detail: effectOf(s.id), note: amounts(s), action: () => use(slot, s.id) })),
		!list.length && { label: note ? 'Nada na mochila para este espaço' : 'Nada na mochila nem na Kafra para este espaço', disabled: true },
		note && { label: note, icon: '⚠', disabled: true, hint: kafra?.error || '' },
		'-',
		{ label: `Abrir a ${place(slot)}`, icon: alchemy(slot) ? '⚗' : '🍲', action: () => openWindow(slot) },
		{ label: 'Avisar quando um efeito acabar', checked: !!Mesa.prefs.warn, action: () => { Mesa.prefs.warn = !Mesa.prefs.warn; Mesa.prefs.save?.(); } },
	], { wide: true, dono, ...(at ? { bottom: at.bottom } : { right: rect.left - 8 }) });
}

// ---------------------------------------------------------------- ícones do jogo
/** Cor do título na tabela do jogo: vermelho = efeito ruim. O servidor confirma quando o tooltip abre. */
const bad = new Map();   // ícone -> 0 | 1, dito pelo servidor
function harmful(icon) {
	if (bad.has(icon)) return !!bad.get(icon);
	const m = /(\d+)\D+(\d+)\D+(\d+)/.exec(StatusTable[icon]?.descript?.[0]?.[1] || '');
	return !!m && +m[1] > +m[2] + 60 && +m[1] > +m[3] + 60;
}
const mark = icon => StatusIcons.look?.(icon)?.element?.classList.toggle('debuff', harmful(icon));
const update = StatusIcons.update, onAppend = StatusIcons.onAppend, onRemove = StatusIcons.onRemove;
StatusIcons.update = function (icon, ...rest) {
	if (icon >= FIRST && icon <= LAST) return undefined;   // tem lugar fixo
	const out = update.call(this, icon, ...rest);
	mark(icon);
	return out;
};
const GUARDA = ORDER.length * STEP + GAP;
StatusIcons.reserved = GUARDA;
// ---------------------------------------------------------------- lugar da barra (#1761)
const barra = () => HotBar.config();
const naLateral = () => barra().b.lugar === 'lado';
let fila = [], arrumando = false;   // quem está em cada lugar, para um efeito que acaba não mexer nos outros
/** O jogo quer pôr um ícone: fora da lateral, todos são postos juntos, com ele já na página. */
StatusIcons.place = () => { if (naLateral()) return false; pede(); return true; };
function pede() { if (!arrumando) { arrumando = true; queueMicrotask(() => { arrumando = false; arruma(); }); } }
function arruma() {
	const host = StatusIcons._host;
	if (!box || !host) return;
	const { b, trava } = barra(), root = StatusIcons.getRoot(), corpo = root.querySelector('#StatusIcons'), lateral = b.lugar === 'lado', com = b.com !== 'off', reserva = com ? GUARDA : 0;
	const states = [...root.querySelectorAll('.state')];
	box.hidden = !com;
	corpo.classList.toggle('livre', !lateral);
	corpo.classList.toggle('tempo', !lateral && b.tempo);
	corpo.classList.toggle('pega', b.lugar === 'solta' && !trava);
	box.classList.toggle('livre', !lateral);
	box.classList.toggle('tempo', !lateral && b.tempo);
	box.classList.toggle('pega', b.lugar === 'solta' && !trava);
	if (lateral) {
		const veio = host.style.left || StatusIcons.reserved !== reserva;
		StatusIcons.reserved = reserva;
		if (!veio && !fila.length) return;
		fila = [];
		for (const p of ['left', 'top', 'right']) host.style.removeProperty(p);
		UiTheme.widget('StatusIcons', host, 'app');
		ORDER.forEach((slot, k) => { const s = seats.get(slot).root; s.style.left = ''; s.style.top = `${k * STEP}px`; });
		for (const n of states) n.style.removeProperty('left');
		fit();
		if (StatusIcons.__active) arrange();
		return;
	}
	UiTheme.widget('StatusIcons', host, 'escuro');   // sobre o jogo, com o tema da barra de atalhos
	fila = ordena(fila, states);
	const k = StatusIcons.scale, W = innerWidth, H = innerHeight, tempo = b.tempo, alto = passoBuff(tempo).alto, cima = b.lugar === 'cima', A = HotBar.ancora();
	const porCima = (A.topo + A.pe) / 2 > H / 2;   // presa na barra: do lado que tem mais tela
	const pos = lugarBuff({ com: com ? ORDER.length : 0, n: fila.length, dir: cima ? 'h' : b.dir, por: b.por, ini: b.ini, junto: b.com === 'junto', tempo, novas: cima ? porCima ? -1 : 1 : b.novas === 'up' ? -1 : 1 });
	let [x, y] = cima ? [b.ini === 'inicio' ? A.esq : b.ini === 'fim' ? A.dir - B * k : A.centro - B * k / 2, porCima ? A.topo - 5 - alto * k : A.pe + 6] : placeOf(b.a, B * k, B * k, W, H);
	[x, y] = dentro(x, y, pos, k, alto, W, H);
	for (const [p, v] of [['left', `${x}px`], ['top', `${y}px`], ['right', 'auto']]) if (host.style[p] !== v) host.style[p] = v;
	const poe = (n, p) => { n.style.left = `${p.x}px`; n.style.top = `${p.y}px`; };
	if (com) ORDER.forEach((slot, i) => poe(seats.get(slot).root, pos[i]));
	fila.forEach((n, i) => { n.style.right = 'auto'; poe(n, pos[(com ? ORDER.length : 0) + i]); });
	tempos();
}
/** Quanto falta de cada efeito, embaixo do ícone. Escreve só o que mudou. */
function tempos() {
	const { b } = barra();
	if (b.lugar === 'lado' || !b.tempo) return;
	for (const n of fila) {
		let t = n.querySelector('.bb-tm');
		if (!t) { t = el('span', 'bb-tm'); n.append(t); }
		const look = StatusIcons.look?.(n.dataset.icon), left = look && look.end !== Infinity ? look.end - Renderer.tick : 0, text = left > 0 ? short(left) : '';
		if (t.textContent !== text) { t.textContent = text; n.classList.toggle('pouco', left > 0 && left < 60000); }
	}
}
/** Onde abre o menu de um espaço: fora da lateral, em cima dele (ou embaixo, na metade de cima da tela); na lateral, à esquerda (nulo). */
function onde(seat) {
	if (naLateral()) return null;
	const r = seat.getBoundingClientRect();
	return r.top > innerHeight / 2 ? { x: r.left, y: 0, bottom: r.top - 6 } : { x: r.left, y: r.bottom + 6 };
}
/** Solta e destravada: arrasta por qualquer ícone. O ponto guardado é o do primeiro ícone, preso à borda ou ao centro mais perto. */
function arrastavel(root) {
	let andou = false;
	root.addEventListener('pointerdown', e => {
		andou = false;
		const { b, trava } = barra(), n = e.target.closest('.state, [data-seat]'), host = StatusIcons._host;
		if (b.lugar !== 'solta' || trava || !n || e.button) return;
		const x0 = e.clientX, y0 = e.clientY, hx = parseFloat(host.style.left), hy = parseFloat(host.style.top);
		const move = m => {
			if (!andou && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return;
			if (!andou) { andou = true; tip.hide(); n.setPointerCapture?.(e.pointerId); }
			host.style.left = `${hx + m.clientX - x0}px`;
			host.style.top = `${hy + m.clientY - y0}px`;
		};
		const fim = () => {
			for (const t of ['pointerup', 'pointercancel']) removeEventListener(t, fim, true);
			removeEventListener('pointermove', move, true);
			if (!andou) return;
			const k = StatusIcons.scale;
			HotBar.configura({}, { a: anchorOf(parseFloat(host.style.left), parseFloat(host.style.top), B * k, B * k, innerWidth, innerHeight) });
		};
		addEventListener('pointermove', move, true);
		for (const t of ['pointerup', 'pointercancel']) addEventListener(t, fim, true);
	});
	root.addEventListener('click', e => { if (andou) { andou = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
	// o clique que arrasta é da interface: o personagem não anda
	for (const name of ['mousedown', 'mouseup']) root.addEventListener(name, e => { if (e.target.closest('.state') && root.querySelector('#StatusIcons.pega')) e.stopImmediatePropagation(); });
}
HotBar.onMuda(arruma);
/**
 * Até onde os ícones descem: 6 px em cima do que a HUD ocupa, quando está no caminho das três primeiras colunas e sobra lugar para os
 * espaços fixos e um ícone. Só refaz os lugares quando o limite muda (cada ícone lê o número pronto, sem medir a tela).
 */
const arrange = StatusIcons.onScale, TOP = 166, SIDE = 20;   // o canto do StatusIcons.css
function fit() {
	const a = HudButtonDock.area(), k = StatusIcons.scale, right = innerWidth - SIDE, left = right - 122 * k;
	const floor = naLateral() && a && a.right > left && a.left < right && a.top - 6 >= TOP + (StatusIcons.reserved + STEP) * k ? a.top - 6 : 0;
	const changed = floor !== StatusIcons.floor;
	StatusIcons.floor = floor;
	return changed;
}
StatusIcons.onScale = StatusIcons.onResize = () => { fit(); if (StatusIcons.__active) arrange(); if (!naLateral()) arruma(); };
HudButtonDock.onLayout(() => { if (fit() && StatusIcons.__active) arrange(); });
StatusIcons.onAppend = function (...args) { fit(); onAppend?.apply(this, args); mount(); clearInterval(clock); clock = setInterval(draw, 1000); };
StatusIcons.onRemove = function (...args) { clearInterval(clock); tip.hide(); return onRemove?.apply(this, args); };
Mesa.onChange(draw);

// ---------------------------------------------------------------- quanto muda, pelo servidor
const known = new Map();   // ícone -> { start, at, data | error }
const skillOf = new Map(); // ícone -> { skill, lv }: não muda enquanto o efeito é o mesmo
let wanted = 0, waiting = 0;
const skillName = id => (textOf(id).name || DB.getSkillName?.(id) || `Habilidade #${id}`);
/** A medida de agora deste efeito, ou nulo enquanto não chegou. */
const current = icon => { const hit = known.get(icon); return hit && hit.start === StatusIcons.look?.(icon)?.start ? hit : null; };
const silent = got => !ask || (!!got?.error && /desconhecido/i.test(got.error));   // servidor sem esta medida
function measure(icon) {
	const look = StatusIcons.look?.(icon), hit = known.get(icon);
	if (!ask || !look || (hit && hit.start === look.start && Date.now() - hit.at < 30000)) return hit;
	wanted = icon;
	if (!waiting) waiting = setTimeout(fetchWanted, 160);   // só quem parou o mouse no ícone
	return hit?.start === look.start ? hit : null;
}
async function fetchWanted() {
	const icon = wanted, look = StatusIcons.look?.(icon);
	if (look && tip.showing(icon)) {
		const got = { start: look.start, at: Date.now() };
		try {
			got.data = JSON.parse(await call('statui', `efeito ${icon}`));
			got.rows = rowsOf(got.data);
			if (!OWN.has(icon)) skillOf.set(icon, { skill: got.data.skill, lv: got.data.lv });
			bad.set(icon, got.data.deb);
			mark(icon);
		} catch (error) { got.error = error.message || 'Sem resposta.'; }
		known.set(icon, got);
		if (tip.showing(icon)) tip.redraw(icon);
	}
	waiting = 0;
	if (wanted !== icon && tip.showing(wanted)) measure(wanted);
}
/** [{ label, value, good }]: atributos, movimento e as linhas da janela Atributos que mudam. */
export function rowsOf({ st, speed, s }) {
	const out = [];
	[...BASE, ...TRAITS].forEach((stat, i) => { const d = st[1][i] - st[0][i]; if (d) out.push({ label: stat.name, value: `${d > 0 ? '+' : '−'}${fmt(Math.abs(d))}`, good: d > 0 }); });
	if (speed[0] !== speed[1] && speed[0] > 0 && speed[1] > 0) { const p = Math.round((speed[0] / speed[1] - 1) * 100); if (p) out.push({ label: 'Velocidade de movimento', value: `${p > 0 ? '+' : '−'}${Math.abs(p)}%`, good: p > 0 }); }
	const tabs = s.map(x => build(x.v, x.data, skillName, id => `Monstro #${id}`)), diff = compareTabs(tabs[0], tabs[1]), seen = new Set();
	for (const row of [...diff.better, ...diff.worse, ...diff.added, ...diff.removed]) {
		if (seen.has(row.label)) continue;
		seen.add(row.label);
		out.push({ label: row.label, value: row.delta || row.b, good: row.good || (!row.delta && row.b !== '—') });
	}
	return out;
}

// ---------------------------------------------------------------- tooltip
const tip = createTip('buff', { selector: '[data-tip-buff]', idOf: n => Number(n.dataset.tipBuff) });
let peeking = 0;
/** A leitura da Kafra para o tooltip: a de agora, ou nulo enquanto a primeira não chega. Só pergunta por quem parou o mouse no espaço. */
function peek(slot) {
	const had = stored.get(slot);
	if (!had || (!had.job && Date.now() - had.at >= FRESH)) {
		clearTimeout(peeking);
		peeking = setTimeout(async () => {
			if (!tip.showing(`seat:${slot}`)) return;
			await readKafra(slot);
			if (tip.showing(`seat:${slot}`)) tip.redraw(`seat:${slot}`);
		}, 160);
	}
	return had && (had.n || had.at) ? had : null;
}
const seatOf = id => String(id).startsWith('seat:') ? Number(String(id).slice(5)) : 0;
const lines = icon => (StatusTable[icon]?.descript || []).map(l => String(l[0] || '').trim()).filter(t => t && !t.includes('%s'));
const skillFor = icon => skillOf.get(icon)?.skill || 0;
/** Título próprio do status; sem ele (só o efeito escrito), o nome da habilidade. */
const titleOf = icon => { const l = lines(icon), first = String(StatusTable[icon]?.descript?.[0]?.[0] || ''); return skillFor(icon) ? skillName(skillFor(icon)) : first && !first.includes('%s') ? l[0] : l[0] || `Efeito #${icon}`; };
function head(art, name, second, third) {
	const h = el('div', 'h'), pic = el('div', 'bf-ico'), n = el('div', 'n');
	if (art) pic.append(art);
	n.append(el('b', '', name), el('div', 'l1', second));
	if (third !== undefined) { const t = el('div', 'l2', third()); n.append(t); liveTime = { node: t, text: third }; }
	h.append(pic, n);
	return h;
}
tip.addSection({ id: 'head', order: 0, label: 'Ícone, nome e tempo', render(id) {
	const slot = seatOf(id);
	if (slot) {
		const now = Mesa.active(slot), group = Mesa.GRUPO.has(slot);
		if (!now) { liveTime = null; return head(figure(slot), `${SLOTS[slot]}: livre`, `Espaço da ${place(slot)}`); }
		return head(ItemSlot.img(plain(now.item)), nameOf(now.item), `${SLOTS[slot]} · ${group ? 'vale para os seus personagens no mapa' : 'só para este personagem'}`,
			() => { const x = Mesa.active(slot); return x ? `Faltam ${long(x.end - Date.now())}` : 'Acabou'; });
	}
	const look = StatusIcons.look?.(id), lv = skillOf.get(id)?.lv;
	if (!look) return null;
	let art = null;
	if (look.img) { art = el('canvas'); art.width = art.height = 32; art.getContext('2d').drawImage(look.img, 0, 0); }
	return head(art, titleOf(id), `${harmful(id) ? 'Efeito ruim' : 'Efeito bom'}${lv ? ` · nível ${lv}` : ''}`,
		() => { const x = StatusIcons.look?.(id); return !x ? 'Acabou' : x.end === Infinity ? 'Sem tempo para acabar' : `Faltam ${long(x.end - Renderer.tick)}`; });
} });
const ROWS = 8;
tip.addSection({ id: 'now', order: 10, label: 'Muda em você agora', render(id, ctx) {
	const slot = seatOf(id);
	if (slot) {
		const now = Mesa.active(slot);
		if (now) { const s = section('O que está dando'); s.append(el('div', 'desc', effectOf(now.item))); return s; }
		// Altura fixa: a Kafra responde depois, e o rodapé não pode descer.
		const s = section('Para usar'), box = el('div', 'bf-stock'), got = peek(slot), list = got ? ready(slot) : [];
		if (!got) for (const w of [130, 100, 115]) { const r = el('div', 'bf-row'); r.append(sk(w), sk(60)); box.append(r); }
		for (const it of list.slice(0, 5)) { const r = el('div', 'bf-row'); r.append(el('span', '', nameOf(it.id)), el('b', '', amounts(it))); box.append(r); }
		if (got && !list.length) box.append(el('div', 'bf-none', got.error ? 'Nada na mochila. A Kafra não respondeu.' : 'Nada na mochila nem na Kafra.'));
		if (list.length > 5) box.append(el('div', 'more', `e mais ${list.length - 5}`));
		s.append(box);
		return s;
	}
	const got = measure(id), s = section('Muda em você agora'), grid = el('div', 'bf-now');
	if (silent(got)) return null;
	if (!got) for (const w of [120, 90, 105]) { const r = el('div', 'bf-row'); r.append(sk(w), sk(34)); grid.append(r); }
	else if (got.error) grid.append(el('div', 'wait', got.error));
	else if (!got.rows.length) grid.append(el('div', 'bf-none', 'Nenhum atributo. O efeito é outro: veja abaixo.'));
	else {
		const list = ctx.full ? got.rows : got.rows.slice(0, ROWS);
		for (const row of list) { const r = el('div', 'bf-row'); r.append(el('span', '', row.label), el('b', row.good ? 'ok' : 'bad', row.value)); grid.append(r); }
		if (list.length < got.rows.length) grid.append(el('div', 'more', `e mais ${got.rows.length - list.length} (Shift mostra)`));
	}
	s.append(grid);
	return s;
} });
tip.addSection({ id: 'what', order: 20, label: 'O que faz', render(id) {
	if (seatOf(id)) return null;
	const skill = skillFor(id), text = skill ? textOf(skill) : null, s = section('O que faz'), d = el('div', 'desc');
	// Os números entram em cima: até eles chegarem, aqui fica o lugar do texto, e nada que já se lia sai do lugar.
	if (!silent(current(id)) && !current(id)) { for (const w of ['92%', '78%', '40%']) { const r = el('div', 'bf-row'); r.append(sk(w)); d.append(r); } s.append(d); return s; }
	if (text?.desc.length) d.append(colorNodes(reflow(text.desc), ink));
	else { const l = lines(id), own = l.length > 1 ? l.slice(1) : l; if (!own.length) return null; d.append(own.join('. ')); }
	s.append(d);
	const lv = skillOf.get(id)?.lv, row = lv && text?.levels.find(r => r.lv === lv);
	if (row) { const r = el('div', 'bf-lv'), t = el('span'); t.append(colorNodes(row.text, ink)); r.append(el('b', '', `Nv ${lv}`), t); s.append(r); }
	return s;
} });
tip.addSection({ id: 'foot', order: 99, label: 'Linha de atalhos', render: id => seatOf(id) ? footer('buff', ['Clique no espaço para escolher o que usar'], { more: false }) : footer('buff') });
addCss(`
.bf-ico{flex:none;width:44px;height:44px;border-radius:min(6px, var(--ui-r-max, 99px));background:var(--ui-slot-bg);border:1px solid var(--ui-slot-line);display:flex;align-items:center;justify-content:center}
.bf-ico img,.bf-ico canvas{width:32px;height:32px;object-fit:contain;image-rendering:pixelated}
.bf-ico svg{width:26px;height:26px;fill:none;stroke:var(--ui-tx-2);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.bf-row{display:flex;justify-content:space-between;gap:12px;min-height:18px;font-size:calc(var(--ui-fs) - 1px)}
.bf-row span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ui-tx-2)}
.bf-row b{flex:none;font-variant-numeric:tabular-nums;color:var(--ui-tx)}
.bf-now{min-height:54px}
.bf-stock{min-height:110px}
.bf-none{color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 1px)}
.bf-lv{display:flex;gap:8px;margin-top:5px;padding:4px 7px;border-radius:min(4px, var(--ui-r-max, 99px));background:var(--ui-sel);font-size:calc(var(--ui-fs) - 1px)}
.bf-lv>b{flex:none;color:var(--ui-ac)}
`);

globalThis.__buffBar = { draw, tip, menu };
export default { mount, draw };
