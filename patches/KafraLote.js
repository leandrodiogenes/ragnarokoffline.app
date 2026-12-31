/**
 * UI/Components/KafraLote/KafraLote.js — marcar itens na grade e mover em lote (#241, #242).
 *
 * Mochila ('inv') e Kafra ('st'): o botão "Selecionar" da barra liga o modo de seleção.
 *  - clique esquerdo marca/desmarca, e a moldura do marcado fica azul (não usa nem equipa);
 *    Shift+clique marca o intervalo desde o último clique;
 *  - "Marcar visíveis" = o que está na tela (aba, busca, filtros avançados; seção recolhida e
 *    item escurecido ficam de fora). "Mover" sem nada marcado vale para os visíveis e pede
 *    confirmação;
 *  - destino + "Tudo" ou "Só o que já existe lá" (pelo id do item);
 *  - puxar um retângulo com o mouse marca o que ficar dentro (#1629, AreaSelect): a partir do vazio, e aí o modo Selecionar liga
 *    sozinho, ou, com ele ligado, a partir de um item não marcado; Shift soma, Ctrl tira;
 *  - arrastar um item marcado leva todos (DragLote, com "×12" no cursor) para a janela que aceitar: depósito da barra lateral, grade
 *    da Kafra, Mochila e o que se registrar com `DragLote.destino`;
 *  - a barra flutua fora da janela (embaixo; em cima, se não couber): aparecer não empurra a grade;
 *  - "Sempre guardar em" fixa todos os marcados num depósito (KafraOrganizar; vale com a Kafra fechada);
 *  - clique direito num marcado (com dois ou mais) abre o menu da seleção (#1693, ItemMenu.openMany): mover, sempre guardar em,
 *    deixar na mochila, travar, copiar. Fora da seleção, o menu normal do item clicado, e as marcas ficam como estão;
 *  - as marcas sobrevivem a aba, busca, ordem e filtro; somem ao trocar de depósito ou fechar.
 * Mochila: favorito, vestido, travado e lixo não entram.
 *
 * O servidor (third-party/inventario/lote.cpp) move direto entre os depósitos, sem passar pela
 * mochila. O pedido vai pelo pacote CZ_PC_SELL_ITEMLIST com a marca 0xFFFE, em pedaços de CHUNK
 * itens: NUNCA como comando de chat (254 bytes), e o socket do servidor derruba pacote > 2 KB.
 * Resposta: @@event kafralote (ExtensionBridge → serverEvent).
 *
 * Ligado por InventarioPlus.attach*; instalado por scripts/mochila/inventory_plus.py.
 * Doc: ro-source/KAFRA-PROJECT.md.
 */
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import Network from 'Network/NetworkManager.js';
import PACKET from 'Network/PacketStructure.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import DragLote from 'UI/Components/UiTheme/DragLote.js';
import AreaSelect from 'UI/Components/UiTheme/AreaSelect.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';

const MARK = 0xFFFE, LAST = 1, EXISTING = 2, UNDO = 4, PLAN = 8, CHUNK = 100, MAX_ITEMS = 5000;
const pref = Preferences.get('KafraLote', { dest: {}, mode: 'all' }, 1.0);
if (!pref.dest || typeof pref.dest !== 'object') pref.dest = {};
const save = () => { try { pref.save(); } catch (_e) { /* sem disco */ } };
const say = (t, err) => ChatBox.addText(t, err ? ChatBox.TYPE.ERROR : ChatBox.TYPE.INFO, ChatBox.FILTER.PUBLIC_LOG);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const ctxs = {};          // 'inv' | 'st' -> estado da janela
let waiting = null;       // pedido em andamento
let canUndo = false;

const kafra = () => { const st = UIManager.getComponent('Storage'); return st?.__active ? st : null; };
const pageName = (st, id) => st.stPageName?.(id) || `Storage ${id}`;

const CSS = `
.kl-toggle.on { background: var(--ui-ac) !important; border-color: var(--ui-ac) !important; color: var(--ui-on-ac) !important; }
.kl-bar { display: none; position: absolute; left: 0; right: 0; top: calc(100% + 4px); z-index: 2; box-shadow: var(--ui-shadow); flex-wrap: wrap; align-items: center; gap: 5px; padding: 5px 6px; box-sizing: border-box; background: var(--ui-bg); border: 1px solid var(--ui-ac); border-radius: min(6px, var(--ui-r-max, 99px)); color: var(--ui-ac); font: calc(var(--ui-fs) - 2px) var(--ui-font); }
.kl-bar.on { display: flex; }
.kl-bar.cima { top: auto; bottom: calc(100% + 4px); }
.kl-bar b { min-width: 78px; }
.kl-bar button, .kl-bar select { height: 22px; padding: 0 7px; border: 1px solid var(--ui-ac); border-radius: min(5px, var(--ui-r-max, 99px)); background: var(--ui-panel); color: var(--ui-ac); font: calc(var(--ui-fs) - 2px) var(--ui-font); }
.kl-bar select { max-width: 150px; padding: 0 3px; }
.kl-bar button:hover:not(:disabled) { background: var(--ui-bg); }
.kl-bar button:disabled { opacity: .45; }
.kl-bar button.kl-go { background: var(--ui-ac); border-color: var(--ui-ac); color: var(--ui-on-ac); font-weight: bold; }
.kl-bar button.kl-go:hover:not(:disabled) { filter: var(--ui-hov-f); background: var(--ui-ac); }
.kl-bar button.kl-go.confirm { background: var(--ui-ac-soft); border-color: var(--ui-ac-line); color: var(--ui-zeny); }
.kl-bar .kl-msg { flex: 1 1 100%; color: var(--ui-ac); }
.kl-bar .kl-msg:empty { display: none; }
.kl-bar .kl-msg.err { color: var(--ui-bad); }
:is(#InventoryV3, #Storage) .kl-mode .item[data-index].kl-on { border-color: var(--ui-ac) !important; background: var(--ui-ac-soft) !important; box-shadow: inset 0 0 0 1px var(--ui-ac) !important; }
.kl-mode .item[data-index].kl-no { opacity: .45; }
`;

// ---------------------------------------------------------------------------
// Marcas
// ---------------------------------------------------------------------------
const contentOf = c => c.comp.getRoot?.()?.querySelector('.container .content');
const itemAt = (c, index) => c.comp.getItemByIndex?.(index) || null;

/** O item pode ir num lote? (Mochila: só o que o servidor e as travas deixam) */
function movable(c, item) {
	if (!item) return false;
	if (c.key === 'st') return true;
	return !item.WearState && !item.PlaceETCTab && !globalThis.__itemMarks?.get?.(item);
}
/** Índices na tela, na ordem (sem cópias do "repetir por classe"). */
function visible(c) {
	const seen = new Set();
	contentOf(c)?.querySelectorAll('.item[data-index]').forEach(n => {
		if (n.style.display === 'none' || n.classList.contains('igrid-dim')) return;
		seen.add(Number(n.dataset.index));
	});
	return [...seen].filter(i => movable(c, itemAt(c, i)));
}
/** Marcados que ainda são o mesmo item. */
function marked(c) {
	for (const [index, id] of c.marks) {
		const item = itemAt(c, index);
		if (!item || item.ITID !== id || !movable(c, item)) c.marks.delete(index);
	}
	return [...c.marks.keys()];
}
function setMark(c, index, on) {
	const item = itemAt(c, index);
	if (on && movable(c, item)) c.marks.set(index, item.ITID);
	else c.marks.delete(index);
}
function clear(c) { c.marks.clear(); c.last = null; }

function paint(c) {
	const content = contentOf(c);
	if (!content) return;
	content.classList.toggle('kl-mode', c.on);
	if (c.on) {
		marked(c);
		content.querySelectorAll('.item[data-index]').forEach(n => {
			const index = Number(n.dataset.index);
			n.classList.toggle('kl-on', c.marks.has(index));
			n.classList.toggle('kl-no', !movable(c, itemAt(c, index)));
		});
	}
	sync(c);
}
function paintSoon(c) {
	if (c.raf) return;
	c.raf = requestAnimationFrame(() => { c.raf = 0; paint(c); });
}

function setMode(c, on) {
	c.on = !!on;
	if (!c.on) clear(c);
	message(c, '');
	disarm(c);
	c.toggle.classList.toggle('on', c.on);
	c.bar.classList.toggle('on', c.on);
	lado(c);
	paint(c);
}
/** A barra fica embaixo da janela; sem espaço na tela, em cima. */
function lado(c) {
	if (!c.on) return;
	const r = c.bar.parentElement.getBoundingClientRect(), h = c.bar.getBoundingClientRect().height + 8;
	c.bar.classList.toggle('cima', r.bottom + h > innerHeight && r.top - h >= 0);
}

// ---------------------------------------------------------------------------
// Barra
// ---------------------------------------------------------------------------
/**
 * Texto ao lado dos botões e, com tom (`true`/'bad' = falhou, 'warn', 'ok'), resultado de ação: também no alto da Mochila/Kafra
 * (#782, UI-PADROES: "Aviso de resultado na janela"). Sem tom (progresso, pedido de confirmação) fica só na barra.
 */
function message(c, text, tone = false) {
	c.msg.textContent = text;
	c.msg.classList.toggle('err', tone === true || tone === 'bad' || tone === 'warn');
	if (c.comp?.__active) UiTheme.winResult(c.comp, text, tone === true ? 'bad' : tone);
}
function disarm(c) {
	clearTimeout(c.armed);
	c.armed = 0;
	c.go.classList.remove('confirm');
}
/** Depósitos de destino (na Kafra, menos o que está aberto). */
function dests(c) {
	const st = kafra();
	if (!st) return [];
	const pages = st.stPages?.() || { cur: 1, list: [] };
	return pages.list.filter(p => c.key === 'inv' || p.id !== pages.cur);
}
function sync(c) {
	if (!c.on) return;
	const n = c.marks.size, list = dests(c), st = kafra();
	c.count.textContent = n ? plural(n, 'marcado', 'marcados') : 'Nada marcado';
	const key = list.map(p => `${p.id}:${p.name}`).join('|');
	if (c.destKey !== key) {
		c.destKey = key;
		c.dest.replaceChildren(...(list.length ? list : [{ id: 0, name: 'Abra a Kafra' }]).map(p => {
			const o = el('option', '', p.name);
			o.value = String(p.id);
			return o;
		}));
		const want = String(pref.dest[c.key] || (c.key === 'inv' && st?.stCurrentPage?.()) || '');
		if (list.some(p => String(p.id) === want)) c.dest.value = want;
	}
	c.mode.value = pref.mode === 'existing' ? 'existing' : 'all';
	if (!c.armed) c.go.textContent = waiting ? 'Movendo…' : n ? `Mover ${n}` : 'Mover visíveis';
	c.go.disabled = !!waiting || !list.length;
	c.undo.disabled = !!waiting || !canUndo || !st;
	c.none.disabled = !n;
	c.pin.disabled = !!waiting || !n || !globalThis.__kafraOrganizar;
}
const syncAll = () => { for (const c of Object.values(ctxs)) sync(c); };

function go(c) {
	if (waiting) return;
	const target = Number(c.dest.value) || 0;
	const picks = marked(c), all = !picks.length;
	const list = all ? visible(c) : picks;
	if (!target) { message(c, 'Abra a Kafra e escolha o depósito de destino.', true); return; }
	if (!list.length) { message(c, 'Nenhum item para mover nesta tela.', true); return; }
	if (all && !c.armed) {
		c.go.classList.add('confirm');
		c.go.textContent = `Confirmar: ${plural(list.length, 'item', 'itens')}`;
		message(c, `Nada marcado: vai mover tudo o que está na tela para ${pageName(kafra(), target)}.`);
		c.armed = setTimeout(() => { disarm(c); message(c, ''); sync(c); }, 5000);
		return;
	}
	disarm(c);
	move(c, target, list);
}

/** "Sempre guardar em" para todos os marcados (pelo id do item). */
function pinMenu(c, event) {
	const org = globalThis.__kafraOrganizar;
	const picks = marked(c), ids = [...new Set(picks.map(index => itemAt(c, index).ITID))];
	if (!org || !ids.length) return;
	const title = `Sempre guardar ${plural(picks.length, 'item', 'itens')} em`;
	const entries = org.pinEntries(ids, async page => {
		message(c, 'Salvando…');
		try { message(c, await org.pin(ids, page, picks.length), 'ok'); } catch (e) { message(c, e.message, true); }
	});
	const r = c.pin.getBoundingClientRect();
	PopupMenu.open(event.clientX || r.left, event.clientY || r.bottom, [{ title }, ...entries]);
}

/**
 * Menu da seleção (#1693): o ItemMenu pergunta se o clique direito foi num marcado desta grade. null = menu normal do item.
 * Pelo global, sem importar o ItemMenu: ele puxa Mochila e Kafra, e a carga em círculo quebraria o client.
 */
function selection(c, item, event) {
	if (!c?.on || !item || !event.composedPath?.().includes(contentOf(c))) return null;
	const picks = marked(c);
	if (picks.length < 2 || !picks.includes(item.index)) return null;
	const was = new Map(c.marks), seen = new Set(visible(c));
	// na hora do clique na opção: só o que ainda é o mesmo item no mesmo lugar (o bot pode ter mexido com o menu aberto)
	const alive = () => [...was].filter(([index, id]) => { const now = itemAt(c, index); return now?.ITID === id && movable(c, now); }).map(([index]) => index);
	const run = fn => () => {
		const list = alive();
		if (!list.length) { message(c, 'Esses itens já não estão aqui.', 'warn'); return; }
		fn(list);
	};
	const st = kafra(), cur = st?.stCurrentPage?.() || 1, busy = !!waiting && 'A Kafra ainda está movendo itens', off = !st ? 'Abra a Kafra primeiro' : busy || '';
	const pages = dests(c).map(p => ({ label: `${p.id} · ${p.name}`, action: run(list => move(c, p.id, list, false)) }));
	const antes = c.key === 'inv' ? [
		{ label: 'Guardar na Kafra', icon: '🏦', disabled: !!off, hint: off || `Em ${pageName(st, cur)}, o depósito aberto`, action: run(list => move(c, cur, list, false)) },
		{ label: 'Guardar em', icon: '📑', disabled: !!off || !pages.length, hint: off, submenu: pages },
	] : [
		{ label: 'Retirar para a Mochila', icon: '⬇', disabled: !!off || !globalThis.__tudo?.move, hint: off, action: run(list => take(c, list)) },
		{ label: 'Mover para a página', icon: '📑', disabled: !!off || !pages.length, hint: off, submenu: pages },
	];
	return { items: picks.map(index => itemAt(c, index)), host: c.comp, fora: picks.filter(i => !seen.has(i)).length,
		vivos: () => alive().map(index => itemAt(c, index)), depois: () => paint(c), antes };
}

/** Marcados da Kafra para a Mochila, num pedido só: o da Tudo que eu tenho (`@tudoui mover m`), que aceita a posição do depósito aberto. */
async function take(c, indexes) {
	const st = kafra();
	if (!st || waiting || st.stBusy?.()) { message(c, st ? 'A Kafra ainda está movendo itens; espere terminar.' : 'Abra a Kafra antes.', true); return; }
	const place = `k${st.stCurrentPage?.() || 1}`;
	const rows = indexes.map(index => ({ index, it: itemAt(c, index) })).filter(r => r.it).map(({ index, it }) => ({ place, key: `s${index - 1}`, id: it.ITID, n: it.count || 1 }));
	message(c, `Retirando ${plural(rows.length, 'item', 'itens')}…`);
	try {
		const r = await globalThis.__tudo.move('m', rows);
		message(c, r.text, r.n ? 'ok' : 'warn');
	} catch (e) { message(c, e.message, true); }
	for (const x of Object.values(ctxs)) paint(x);
}

// ---------------------------------------------------------------------------
// Pedido
// ---------------------------------------------------------------------------
const sleep = ms => new Promise(r => setTimeout(r, ms));
function sendRows(rows) {
	const pkt = new PACKET.CZ.PC_SELL_ITEMLIST();
	for (const [index, count] of rows) pkt.itemList.push({ index, count });
	Network.sendPacket(pkt);
}
function reply(c, total) {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => { waiting = null; syncAll(); reject(Error('O servidor não respondeu; confira os depósitos.')); }, 30000 + total * 5);
		waiting = text => {
			clearTimeout(timer);
			waiting = null;
			const cut = String(text).indexOf('|'), kind = text.slice(0, cut), body = text.slice(cut + 1);
			if (kind !== 'ok') { reject(Error(body || 'Resposta inválida do servidor.')); return; }
			try { resolve(JSON.parse(body)); } catch (_e) { reject(Error('Resposta inválida do servidor.')); }
		};
		waiting.cancel = () => { clearTimeout(timer); waiting = null; syncAll(); resolve(null); };
		syncAll();
	});
}

/** `existing`: só o que já existe no destino. O menu da seleção manda false: ele diz que leva todos, seja qual for a escolha da barra. */
async function move(c, target, indexes, existing = pref.mode === 'existing') {
	const st = kafra();
	if (!st) { message(c, 'Abra a Kafra antes.', true); return; }
	if (waiting || st.stBusy?.()) { message(c, 'A Kafra ainda está movendo itens; espere terminar.', true); return; }
	const cur = st.stCurrentPage?.() || 1;
	if (c.key === 'st' && target === cur) return;
	const rows = indexes.map(index => ({ index, item: itemAt(c, index) })).filter(r => movable(c, r.item))
		.slice(0, MAX_ITEMS).map(r => ({ index: r.index, id: r.item.ITID, count: r.item.count || 1 }));
	if (!rows.length) { message(c, 'Nenhum item para mover.', true); return; }
	pref.dest[c.key] = target;
	save();
	message(c, `Movendo ${plural(rows.length, 'item', 'itens')}…`);
	const flags = existing ? EXISTING : 0;
	const done = reply(c, rows.length);
	try {
		for (let at = 0; at < rows.length; at += CHUNK) {
			if (at) await sleep(60);   // um pacote por vez: o buffer de leitura do servidor tem 2 KB
			const part = rows.slice(at, at + CHUNK);
			const out = [[MARK, flags | (at + CHUNK >= rows.length ? LAST : 0)], [c.key === 'inv' ? 0 : cur, target - 1]];
			for (const r of part) out.push([r.index, r.count], [r.id & 0xFFFF, r.id >>> 16]);
			sendRows(out);
		}
		const r = await done;
		canUndo = !!r.undo;
		noteIndex(c, st, target, rows);
		const text = summary(r, pageName(st, target));
		say(`Kafra: ${text}`, !r.n);
		message(c, text, r.n ? 'ok' : 'warn');
	} catch (e) {
		say(`Kafra: ${e.message}`, true);
		message(c, e.message, true);
	}
	for (const x of Object.values(ctxs)) paint(x);
}

function summary(r, name) {
	if (r.lotes > 1) name = plural(r.lotes, 'destino', 'destinos');
	const extra = [];
	if (r.fora) extra.push(`${r.fora} não ${r.fora === 1 ? 'existe' : 'existem'} lá`);
	if (r.cheio) extra.push(`${r.cheio} sem espaço`);
	if (r.recusado) extra.push(r.volta ? `${r.recusado} já não ${r.recusado === 1 ? 'estava' : 'estavam'} lá` : `${plural(r.recusado, 'recusado', 'recusados')}`);
	const head = r.n ? `${plural(r.n, 'item', 'itens')} (${plural(r.q, 'unidade', 'unidades')}) ${r.volta ? 'de volta em' : 'para'} ${name}` : 'nada foi movido';
	if (r.parou) extra.push('parou no meio porque a Kafra mudou de página');
	return head + (extra.length ? `; ${extra.join(', ')}` : '') + '.';
}

/** Índice das páginas (#174): soma no destino o que saiu daqui (a lista local já foi atualizada). */
function noteIndex(c, st, target, rows) {
	const got = {};
	for (const r of rows) {
		const now = itemAt(c, r.index);
		const n = r.count - (now && now.ITID === r.id ? now.count || 1 : 0);
		if (n > 0) got[r.id] = (got[r.id] || 0) + n;
	}
	st.stIndexAdd?.(target, got);
}

async function undo(c) {
	if (waiting || !kafra()) return;
	message(c, 'Desfazendo…');
	try {
		message(c, await undoLast(), 'ok');
	} catch (e) {
		say(`Kafra: ${e.message}`, true);
		message(c, e.message, true);
	}
	for (const x of Object.values(ctxs)) paint(x);
}

/**
 * Pedido sem janela própria (Organizar, Tudo que eu tenho): devolve o resumo, que também vai para o chat. Vale com a Kafra fechada (#1025).
 * `send` manda o pedido; se devolver `false`, nada vai se mover e a resposta é ''. De fora: `KafraLote.pedir(total, send, names)`.
 */
async function plain(total, send, names = null) {
	const st = UIManager.getComponent('Storage');
	if (waiting || (st?.__active && st.stBusy?.())) throw Error('A Kafra ainda está movendo itens; espere terminar.');
	const done = reply(null, total), mine = waiting;
	done.catch(() => {});   // se o envio falhar antes, ninguém mais espera por ela
	let sent;
	try { sent = await send(); } catch (e) { if (waiting === mine) mine.cancel(); throw e; }
	if (sent === false) { if (waiting === mine) mine.cancel(); return ''; }   // nada vai se mover: não há resultado para esperar
	const r = await done;
	canUndo = !!r.undo;
	const name = id => names?.(id) || (st ? pageName(st, id) : `Storage ${id}`);
	const text = summary(r, r.para ? name(r.para) : 'Mochila');
	say(`Kafra: ${text}`, !r.n);
	for (const x of Object.values(ctxs)) paint(x);
	lastResult = r;
	return text;
}
let lastResult = null;
const undoLast = names => plain(5000, () => sendRows([[MARK, LAST | UNDO], [0, 0]]), names);
/**
 * Executa a prévia do Organizar (#246); `off` = linhas desmarcadas; `alt` = [[linha, página], ...] que vão para outro
 * depósito só desta vez (#1026). `names(página)` = nome do depósito para o resumo (com a Kafra fechada).
 */
const runPlan = (token, off, total, alt = [], names = null) => plain(total, async () => {
	const rows = [...off.map(seq => [seq, 0]), ...alt.map(([seq, page]) => [seq, page])];
	for (let at = 0; !at || at < rows.length; at += CHUNK) {
		if (at) await sleep(60);
		sendRows([[MARK, PLAN | (at + CHUNK >= rows.length ? LAST : 0)], [token, 0], ...rows.slice(at, at + CHUNK)]);
	}
}, names);

/** ExtensionBridge: `@@event kafralote ok|{...}` ou `err|...`. */
function serverEvent(text) {
	text = String(text);
	if (text.startsWith('vagas|')) {   // ocupação dos depósitos tocados, que podem não estar abertos
		const st = UIManager.getComponent('Storage');
		for (const part of text.slice(6).split(',')) { const [page, used] = part.split(':').map(Number); st?.stSetUsed?.(page, used); }
		return;
	}
	for (const fn of [...ouvintes]) fn(text);   // outras janelas (Mercado, #751) que pediram um lote pelo @kafraui tirar
	if (waiting) waiting(text);
}
const ouvintes = new Set();
/** Escuta os resultados do lote (`ok|{json}` / `err|texto`); devolve a função que para de escutar. */
const ouvir = fn => { ouvintes.add(fn); return () => ouvintes.delete(fn); };

// ---------------------------------------------------------------------------
// Ligação com as janelas
// ---------------------------------------------------------------------------
function attach(key, comp) {
	const root = comp.getRoot?.();
	const tools = root?.querySelector(key === 'inv' ? '#InventoryV3 .inv-toolbar' : '#Storage .st-toolbar');
	const content = root?.querySelector('.container .content');
	if (!tools || !content || root.querySelector('.kl-bar')) return;
	const style = document.createElement('style');
	style.textContent = CSS;
	root.append(style);

	const c = ctxs[key] = { key, comp, on: false, marks: new Map(), last: null, armed: 0, raf: 0, destKey: null };
	const btn = (cls, text, title, fn) => {
		const b = el('button', cls, text);
		b.type = 'button';
		if (title) b.title = title;
		b.addEventListener('mousedown', e => e.stopPropagation());
		b.addEventListener('click', fn);
		return b;
	};
	c.toggle = btn('ip-btn kl-toggle', '☑ Selecionar', 'Marcar itens na grade para mover em lote', () => setMode(c, !c.on));
	c.bar = el('div', 'kl-bar');
	c.bar.addEventListener('mousedown', e => e.stopPropagation());
	c.count = el('b');
	const mark = btn('', 'Marcar visíveis', 'Marca o que está na tela (aba, busca e filtros)', () => { for (const i of visible(c)) setMark(c, i, true); paint(c); });
	c.none = btn('', 'Limpar', 'Desmarca tudo', () => { clear(c); paint(c); });
	c.dest = el('select');
	c.dest.title = 'Depósito de destino';
	c.dest.addEventListener('change', () => { pref.dest[key] = Number(c.dest.value) || 0; save(); disarm(c); sync(c); });
	c.mode = el('select');
	c.mode.title = 'O que mover';
	for (const [v, t] of [['all', 'Tudo'], ['existing', 'Só o que já existe lá']]) { const o = el('option', '', t); o.value = v; c.mode.append(o); }
	c.mode.addEventListener('change', () => { pref.mode = c.mode.value; save(); disarm(c); syncAll(); });
	c.go = btn('kl-go', 'Mover', '', () => go(c));
	c.undo = btn('', 'Desfazer', 'Devolve o último lote movido', () => undo(c));
	c.pin = btn('', '📌 Sempre guardar em…', 'Os itens marcados passam a morar no depósito escolhido (o Organizar leva eles para lá)', e => pinMenu(c, e));
	c.msg = el('span', 'kl-msg');
	c.bar.append(c.count, mark, c.none, el('span', '', '→'), c.dest, c.mode, c.go, c.undo, c.pin, c.msg);
	tools.append(c.toggle);
	root.querySelector(key === 'inv' ? '#InventoryV3' : '#Storage').append(c.bar);
	window.addEventListener('mouseup', () => { if (c.on) requestAnimationFrame(() => lado(c)); });   // a janela pode ter mudado de lugar ou de tamanho
	for (const t of ['keydown', 'keyup', 'keypress']) c.bar.addEventListener(t, e => { if (e.key !== 'Escape') e.stopPropagation(); });

	// clique esquerdo marca; Alt/Ctrl+clique continuam com a função da janela
	const cellOf = e => c.on && e.button === 0 && !e.altKey && !e.ctrlKey ? e.target.closest?.('.item[data-index]') : null;
	content.addEventListener('click', e => {
		const cell = cellOf(e);
		if (!cell) return;
		e.preventDefault();
		e.stopImmediatePropagation();
		const index = Number(cell.dataset.index), on = !c.marks.has(index);
		const order = e.shiftKey && c.last !== null ? visible(c) : null;
		const a = order ? order.indexOf(c.last) : -1, b = order ? order.indexOf(index) : -1;
		if (a >= 0 && b >= 0) for (const i of order.slice(Math.min(a, b), Math.max(a, b) + 1)) setMark(c, i, true);
		else setMark(c, index, on);
		c.last = index;
		message(c, '');
		disarm(c);
		paint(c);
	}, true);
	content.addEventListener('dblclick', e => {
		if (!cellOf(e)) return;
		e.preventDefault();
		e.stopImmediatePropagation();
	}, true);
	let base = new Map();
	AreaSelect.attach(content, {
		item: '.item[data-index]',
		pode: (_e, cell) => !cell || (c.on && !c.marks.has(Number(cell.dataset.index))),
		comeca: () => { if (!c.on) setMode(c, true); base = new Map(c.marks); message(c, ''); disarm(c); },
		muda: (cells, modo) => {
			c.marks = new Map(modo === 'troca' ? [] : base);
			for (const cell of cells) if (cell.style.display !== 'none' && !cell.classList.contains('igrid-dim')) setMark(c, Number(cell.dataset.index), modo !== 'tira');
			paint(c);
		},
		acaba: () => { c.last = null; },
	});
	// arrastar um dos marcados leva o lote; antes do arrasto do próprio item, que leva um só
	const junto = index => {   // os marcados, se este é um deles e não está sozinho
		const picks = c.on && c.marks.has(index) ? marked(c) : [];
		return picks.length > 1 ? { itens: picks.map(i => itemAt(c, i)), dona: comp } : null;
	};
	content.addEventListener('dragstart', e => {
		const cell = e.target.closest?.('.item[data-index]'), l = cell && junto(Number(cell.dataset.index));
		if (!l) return;
		e.stopImmediatePropagation();
		DragLote.start(e, { from: ORIGEM[key], img: cell.querySelector('.icon'), ...l });
	}, true);
	DragLote.origem(ORIGEM[key], item => junto(item.index));
	content.addEventListener('dragend', () => paintSoon(c));
	if (key === 'st') DragLote.destino(comp, { de: ['Inventory', 'Storage'], soltar: paraKafra, marca: naBarra,
		aceita: (l, e) => (l.from === 'Storage' && !paginaDe(e) ? 'Solte num depósito da barra lateral.' : '') });
	else DragLote.destino(comp, { de: ['Storage', 'CartItems'], soltar: l => { if (l.from === 'CartItems') { globalThis.__loteDoCarrinho?.(l, comp); return; } const v = DragLote.vivos(l, i => itemAt(ctxs.st, i)); if (v.length) take(ctxs.st, v.map(i => i.index)); } });
	new MutationObserver(() => { if (c.on) paintSoon(c); }).observe(content, { childList: true });
	paint(c);
}

const ORIGEM = { inv: 'Inventory', st: 'Storage' };
const paginaDe = e => (e?.composedPath?.() || []).find(n => n.classList?.contains('sp-pg')) || null;
/** Realce do depósito embaixo do lote. */
function naBarra(e) {
	const row = paginaDe(e);
	ctxs.st?.comp.getRoot?.()?.querySelectorAll('.sp-pg.drop').forEach(n => { if (n !== row) n.classList.remove('drop'); });
	row?.classList.add('drop');
}
/** Lote solto na Kafra: no depósito da barra lateral, ou no aberto. */
function paraKafra(l, e) {
	naBarra(null);
	const c = ctxs[l.from === 'Storage' ? 'st' : 'inv'], row = paginaDe(e), v = c ? DragLote.vivos(l, i => itemAt(c, i)) : [];
	if (v.length) move(c, row ? Number(row.dataset.id) : kafra()?.stCurrentPage?.() || 1, v.map(i => i.index));
}

/**
 * Soltou um item numa página da barra lateral ou na grade da Kafra (`target` = página aberta).
 * true = era um item marcado: o lote inteiro vai.
 */
function drop(from, item, target) {
	const c = ctxs[from === 'Inventory' ? 'inv' : from === 'Storage' ? 'st' : ''];
	if (!c?.on || !item || !target) return false;
	const picks = marked(c);
	if (picks.length < 2 || !picks.includes(item.index)) return false;
	move(c, target, picks);
	return true;
}

/** Trocou de depósito (as marcas são da página) ou renomeou/reordenou a lista. */
function pageChanged() {
	const c = ctxs.st;
	if (c) { clear(c); disarm(c); message(c, ''); paint(c); }
	if (ctxs.inv) sync(ctxs.inv);
}
/** A Kafra fechou. */
function closed() {
	if (ctxs.st) clear(ctxs.st);
	if (ctxs.inv) sync(ctxs.inv);
}

DragLote.avisar(texto => NotifyCenter.aviso({ icon: '☑', title: 'Vários itens marcados', text: texto }));

const KafraLote = { attach, drop, pageChanged, closed, sync: syncAll, serverEvent, runPlan, pedir: plain, undoLast, ouvir, canUndo: () => canUndo && !waiting,
	busy: () => !!waiting, last: () => lastResult };
globalThis.__kafraLote = KafraLote;
const selecao = (globalThis.__itemMenuSelecao ??= {});
selecao.inventory = (item, event) => selection(ctxs.inv, item, event);
selecao.storage = (item, event) => selection(ctxs.st, item, event);
export default KafraLote;
