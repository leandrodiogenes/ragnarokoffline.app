/**
 * UI/Components/AutoSellWindow/AutoStorePane.js — o conteúdo da janela do Auto Store
 * (AutoStoreWindow; A2 de ro-source/AUTOITENS-PROJECT.md).
 *
 * O servidor é o C++ do map-server (@autostore, third-party/autocaca/.../autoitens.cpp): guarda o
 * excedente e repõe do armazém SEM a Kafra aberta (ou só perto de uma, se você pedir). As regras
 * são as mesmas do antigo mod auto-store (mod store "auto-store"):
 *   modo 0 — Guardar: passou de "gatilho" na mochila, guarda deixando "manter";
 *   modo 1 — Repor: menos que "gatilho" na mochila, tira do armazém até ele;
 *   modo 2 — Guardar e repor: guarda como o modo 0 e, com menos que "repor" na mochila, tira até "repor".
 * A AutoStoreWindow monta o conteúdo (mountStorePane) e o ciclo de 8 s dela chama storeTick().
 */
import Client from 'Core/Client.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import DB from 'DB/DBManager.js';
import ItemInfo from 'UI/Components/ItemInfo/ItemInfo.js';
import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { searchItems } from 'Plugins/Ragnarok/PluginWindows.mjs';
import { CASA_NOMES } from 'UI/Components/KafraOrganizar/KafraOrganizar.js';
import { CATEGORIES, categoryOf } from 'UI/Components/ItemCategory/ItemCategory.js';
import ItemGrid from 'UI/Components/ItemGrid/ItemGrid.js';
import * as RegraLote from './RegraLote.js';

import UiTheme from 'UI/Components/UiTheme/UiTheme.js'; // campo de busca único (#555)
const CMD = 'autostore';
const SCOPE = { 0: 'Global', 1: 'Conta', 2: 'Personagem' };

let getAsk = () => null;
let onState = () => {};    // avisa a janela/ícone quando o "ligado" muda
let box = null;            // o container .st-body
let src = 'rules';
let busy = false;
let loaded = false;
let enabled = false, kafra = false, nearKafra = false;
let storUsed = 0, storMax = 0;
let editor = null;         // { id, fresh, touched, hint } — hint = sugestão do servidor (#359)
const rules = new Map();   // id -> { id, trigger, keep, active, mode, scope, rmin }
const ignores = new Set();
let bag = [];              // [{ id, n, type }] na ordem da mochila
let stor = [];             // [{ id, n }] do armazém escolhido (storPage)
let storPage = 1;          // página da Kafra mostrada na aba Armazém (#378)
const cat = { inv: '', stor: '' };  // aba de categoria de cada lista ('' = Todos)
const picked = new Set();  // itens marcados para a regra em lote (#385); vale entre listas e abas
let shown = [];            // itens marcáveis na lista desenhada agora ("Marcar todos")

const $ = s => box?.querySelector(s);

// Último "Aplicar em" escolhido (#384): regra nova já vem com ele. localStorage, por conta.
const uiPrefs = Preferences.get('AutoStorePane', { scope: {} }, 1.0);
if (!uiPrefs.scope || typeof uiPrefs.scope !== 'object') uiPrefs.scope = {};
const validScope = v => [0, 1, 2].includes(Number(v));
const lastScope = () => {
	const v = uiPrefs.scope[Number(Session.AID) || 0];
	return validScope(v) ? Number(v) : 2;
};
function rememberScope(v) {
	if (!validScope(v)) return;
	uiPrefs.scope[Number(Session.AID) || 0] = Number(v);
	uiPrefs.save?.();
}

// Paginas da Kafra (StoragePages.js, no client): ordem/nomes das paginas visiveis. Pagina 1 =
// armazem principal; o servidor transborda o Guardar para as paginas seguintes dessa ordem.
function storagePages() {
	let pref = null;
	try { pref = JSON.parse(localStorage.getItem('StoragePages') || 'null'); } catch (_e) { pref = null; }
	const list = Array.isArray(pref?.list) && pref.list.length ? pref.list.map(Number).filter(n => n >= 1 && n <= 20) : [1];
	if (!list.includes(1)) list.unshift(1);
	const meta = pref?.meta || {};
	return { list, name: n => meta[n]?.name || `Storage ${n}` };
}
let pagesSent = '';
async function syncPages() {
	const csv = storagePages().list.join(',');
	if (csv === pagesSent) return;
	await request(`pages ${csv}`);
	pagesSent = csv;
}
const fmt = n => Number(n || 0).toLocaleString('pt-BR');
const nameOf = id => DB.getItemInfo(id)?.identifiedDisplayName || `Item #${id}`;

function el(tag, className, text) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

/** Rodapé; `result = false` (estado, não ação): sem aviso no alto da janela. */
function status(text, kind, result = true) {
	const s = $('.st-status');
	if (!s) return;
	s.textContent = text || '';
	s.className = `aw-status st-status ${kind || ''}`;
	if (result && box?.isConnected) UiTheme.winResult(box, text, kind);   // resultado de ação também no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela")
}

function icon(id) {
	return ItemSlot.img(id);
}

function itemInfo(id, event) {
	event?.preventDefault?.();
	event?.stopImmediatePropagation?.();
	ItemTooltip.hide();
	if (!DB.getItemInfo(id)) return;
	if (ItemInfo.uid === id && ItemInfo.__active) { ItemInfo.remove(); return; }
	ItemInfo.append();
	ItemInfo.uid = id;
	ItemInfo.setItem({ ITID: id, IsIdentified: 1, count: 1, type: DB.getItemInfo(id).type ?? 3 });
}

// ---------------------------------------------------------------------------
// Servidor
// ---------------------------------------------------------------------------
let queue = Promise.resolve();
function request(line, timeout = 9000) {
	const ask = getAsk();
	if (!ask) return Promise.reject(new Error('Servidor indisponível.'));
	const run = queue.then(async () => {
		try {
			const reply = String(await ask(CMD, line, timeout));
			if (reply.startsWith('err|')) throw new Error(reply.slice(4));
			if (!reply.startsWith('ok|')) throw new Error('O servidor não reconheceu o pedido do Auto Store.');
			return reply.slice(3);
		} finally { await new Promise(r => setTimeout(r, 60)); }
	});
	queue = run.catch(() => {});
	return run;
}

const parseItems = body => body.split(',').filter(Boolean).map(e => {
	const [id, n, type] = e.split(':').map(Number);
	return { id, n, type };
}).filter(x => x.id > 0);

// Ordenar (#383): o seletor do ItemGrid, o mesmo da Mochila/Kafra, lembrado por lista + aba (+ armazém).
const SORT = 'as';
const itemOf = x => ({ ITID: x.id, count: x.n, type: x.type, IsIdentified: 1 });
ItemGrid.register(SORT, {
	label: 'Auto Store',
	theme: 'dark',
	sortByKey: true,
	host: () => box,
	refresh: () => draw(),
	groupKey: () => (src === 'stor' ? `as:st:${storPage}:${cat.stor || 'all'}` : `as:inv:${cat.inv || 'all'}`),
});

async function sync() {
	await syncPages().catch(() => {});
	const body = await request('list');
	const p = body.split('|');
	setEnabled(p[0] === '1');
	kafra = p[1] === '1';
	nearKafra = p[2] === '1';
	rules.clear();
	for (const e of (p[3] || '').split(',').filter(Boolean)) {
		const [id, trigger, keep, active, mode, scope, rmin, page] = e.split(':').map(Number);
		if (id > 0) rules.set(id, { id, trigger, keep, active: active === 1, mode: mode === 1 || mode === 2 ? mode : 0, scope, rmin: rmin || 0, page: page >= 1 && page <= 20 ? page : 1 });
	}
	ignores.clear();
	for (const x of (await request('ignores')).split(',')) if (Number(x) > 0) ignores.add(Number(x));
	bag = parseItems(await request('inventory'));
	await loadStorage();
	loaded = true;
}

async function loadStorage() {
	let body;
	try { body = await request(`storage ${storPage}`); } catch (e) {
		if (storPage === 1) throw e;
		storPage = 1;  // a página sumiu da Kafra: volta para a principal
		body = await request('storage 1');
	}
	const s = body.split('|');
	storUsed = Number(s[0]) || 0;
	storMax = Number(s[1]) || 0;
	stor = parseItems(s[2] || '');
}

function setEnabled(on) {
	if (on === enabled && loadedState) return;
	enabled = on;
	loadedState = true;
	onState(on);
}
let loadedState = false;

// #471: desligado, o ciclo de 8 s não pergunta ao servidor (era um comando de chat + atcommand a cada 8 s, para sempre).
// Confere de novo a cada OFF_CHECK (ligado por @comando ou em outro lugar), ao trocar de personagem e ao ligar na janela.
const OFF_CHECK = 60000;
let offCheckedAt = 0, tickWho = null;
/** Chamado pelo ciclo de 8 s da janela: guarda/repõe e devolve o texto para o chat (ou ''). `who`: personagem atual. */
export async function storeTick(who = null) {
	if (!getAsk()) return '';
	if (who !== tickWho) { tickWho = who; offCheckedAt = 0; }
	if (loadedState && !enabled && Date.now() - offCheckedAt < OFF_CHECK) return '';
	offCheckedAt = Date.now();
	await syncPages().catch(() => {});
	const p = (await request('tick')).split('|');
	const was = enabled;
	setEnabled(p[2] !== 'desligado');
	if (was !== enabled && box?.isConnected) draw();
	const stored = Number(p[0]) || 0, restocked = Number(p[1]) || 0;
	if (!stored && !restocked) return '';
	const parts = [];
	if (stored) parts.push(`guardou ${fmt(stored)} ${stored === 1 ? 'item' : 'itens'}`);
	if (restocked) parts.push(`repôs ${fmt(restocked)} do armazém`);
	if (box?.isConnected) refresh(true);
	return `Auto Store: ${parts.join(' · ')}.`;
}

/** Botão "Executar" da janela da Kafra: guarda/repõe agora e devolve a frase para mostrar. */
export async function runNow() {
	if (!getAsk()) return 'Auto Store indisponível.';
	await syncPages().catch(() => {});
	const p = (await request('tick')).split('|');
	if (p[2] === 'desligado') setEnabled(false);
	const s = Number(p[0]) || 0, r = Number(p[1]) || 0;
	if (box?.isConnected) refresh(true);
	if (p[2]) return `Auto Store não executou: ${p[2]}.`;
	return s || r ? `Guardou ${fmt(s)}, repôs ${fmt(r)}.` : 'Nada para guardar ou repor agora.';
}

// ---------------------------------------------------------------------------
// Depósito sugerido (#359): @kafraui onde <item> — a mesma ordem do Organizar da Kafra
// (Sempre guardar em > casa por nome > casa por categoria) e, sem casa, onde já tem mais.
// ---------------------------------------------------------------------------
const POR = { FIXADO: 1, NOME: 2, CATEGORIA: 3, TEM: 4 };
const fromHex = h => decodeURIComponent(String(h || '').replace(/../g, '%$&'));

async function askKafra(line) {
	const ask = getAsk();
	if (!ask) throw new Error('Servidor indisponível.');
	const text = String(await ask('kafraui', line, 9000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw new Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1));
}

async function loadHint(id) {
	let d;
	try { d = await askKafra(`onde ${id}`); } catch (_e) { return; }  // sem sugestão: o editor segue igual
	if (editor?.id !== id) return;
	editor.hint = { s: d.s, r: d.r, cat: d.c, name: fromHex(d.n), full: d.cheio === 1, homes: d.h || [], at: new Map((d.t || []).map(([pg, n, free]) => [pg, { n, free }])) };
	fillPages();
	if (editor.fresh && !editor.touched) pickSuggested();
	drawEditor();
}

/** Página que a sugestão indica para o modo: Guardar = a casa; Repor = onde há mais do item. */
function suggestedPage(mode) {
	const h = editor?.hint;
	if (!h) return 0;
	if (mode !== 1) return h.s;
	let best = 0, most = 0;
	for (const [pg, x] of h.at) if (x.n > most) { most = x.n; best = pg; }
	return best;
}

function pickSuggested() {
	const pg = suggestedPage(Number($('.st-mode').value));
	if (pg) $('.st-page').value = String(pg);
}

function fillPages() {
	const pages = storagePages();
	const sel = $('.st-page');
	const keep = sel.value || String(editor?.want || 1);
	const h = editor?.hint;
	const mode = Number($('.st-mode').value);
	const star = suggestedPage(mode);
	const opts = [...new Set([...pages.list, ...(keep === 'auto' ? [] : [Number(keep)]), ...(star ? [star] : [])])].map(n => {
		const x = h?.at.get(n);
		const extra = [n === star ? '★ sugerido' : '', x?.n ? `tem ${fmt(x.n)}` : ''].filter(Boolean).join(' · ');
		const o = el('option', '', `${n} · ${pages.name(n)}${extra ? `  (${extra})` : ''}`);
		o.value = String(n);
		return o;
	});
	if (editor?.batch) {   // lote: cada item no seu depósito (#359)
		const o = el('option', '', mode === 1 ? '★ Onde há mais de cada item' : '★ Casa de cada item');
		o.value = 'auto';
		opts.unshift(o);
	}
	sel.replaceChildren(...opts);
	sel.value = keep;
}

function whyText(h, mode) {
	const at = pg => h.at.get(pg) || { n: 0, free: 0 };
	if (mode === 1) {
		const pg = suggestedPage(1);
		return pg ? `${storagePages().name(pg)}: é onde há mais (${fmt(at(pg).n)}); o Repor começa por ele.` : 'Nenhum depósito tem este item agora.';
	}
	const name = storagePages().name(h.s);
	const why = h.r === POR.FIXADO ? 'você fixou este item lá (Sempre guardar em)'
		: h.r === POR.NOME ? `casa do conjunto "${h.name}"`
		: h.r === POR.CATEGORIA ? `casa de ${CASA_NOMES[h.cat] || 'outra categoria'}`
		: h.r === POR.TEM ? `o item não tem casa e é onde já há mais (${fmt(at(h.s).n)})` : '';
	if (!h.s) return `Sem sugestão: o item não tem casa (${CASA_NOMES[h.cat] || '?'}) e não está em nenhum depósito.`;
	const info = h.r === POR.TEM ? '' : ` · tem ${fmt(at(h.s).n)} lá`;
	return `${name}: ${why}${info} · ${fmt(at(h.s).free)} vagas${h.full ? ' · cheio: vai para os depósitos seguintes' : ''}.`;
}

/** Linha da sugestão e a caixinha de fixar, abaixo dos campos. */
function drawHint() {
	const box = $('.st-ed-sugg'), pin = $('.st-ed-pinbox');
	if (editor?.batch) {
		pin.hidden = true;
		box.hidden = $('.st-page').value !== 'auto';
		$('.st-ed-use').hidden = true;
		$('.st-ed-why').textContent = Number($('.st-mode').value) === 1
			? 'Cada item repõe começando pelo depósito onde há mais dele.'
			: 'Cada item vai para a casa dele (Sempre guardar em, conjunto ou categoria); sem casa, para onde já tem mais; sem nada, Storage 1.';
		return;
	}
	const h = editor?.hint;
	if (!h) { box.hidden = true; pin.hidden = true; return; }
	const mode = Number($('.st-mode').value), chosen = Number($('.st-page').value) || 1;
	const best = suggestedPage(mode);
	box.hidden = false;
	$('.st-ed-why').textContent = whyText(h, mode);
	const use = $('.st-ed-use');
	use.hidden = !best || best === chosen;
	use.textContent = `Usar ${storagePages().name(best)}`;
	// Guardar fora da casa: sem fixar, o Organizar da Kafra leva o item de volta para a casa.
	const conflict = mode !== 1 && h.homes.length > 0 && !h.homes.includes(chosen);
	pin.hidden = !conflict;
	if (conflict) {
		const back = storagePages().name(h.homes[0]);
		$('.st-ed-pintext').textContent = h.r === POR.FIXADO
			? `Mudar o "Sempre guardar em" deste item para ${storagePages().name(chosen)} (hoje: ${back})`
			: `Fixar o item em ${storagePages().name(chosen)} (senão o Organizar da Kafra leva de volta para ${back})`;
	}
}

// ---------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------
function ruleText(r) {
	const pg = ` · ${storagePages().name(r.page || 1)}`;
	if (r.mode === 1) return `Repõe do armazém até ${fmt(r.trigger)} na mochila${pg}`;
	if (r.mode === 2) return `Guarda o que passar de ${fmt(r.trigger)} (mantém ${fmt(Math.max(r.keep, r.rmin))}) · repõe até ${fmt(r.rmin)}${pg}`;
	return `Guarda o que passar de ${fmt(r.trigger)}, mantém ${fmt(r.keep)}${pg}`;
}
const MODE_TAG = ['GUARDAR', 'REPOR', 'GUARDAR E REPOR'];

function itemRow(id, sub, actions, tag, pickable = false) {
	const row = el('div', 'aw-row st-row');
	if (pickable) {
		// a linha inteira marca (a caixinha é só o desenho); botões e menu do item seguem normais
		shown.push(id);
		const mark = el('span', 'st-pickbox');
		const check = el('input');
		check.type = 'checkbox';
		check.tabIndex = -1;
		mark.append(check);
		row.append(mark);
		row.classList.add('pick');
		const paint = () => { check.checked = picked.has(id); row.classList.toggle('on', check.checked); };
		paint();
		row.addEventListener('click', e => {
			if (e.target.closest('button')) return;
			if (picked.has(id)) picked.delete(id); else picked.add(id);
			paint();
			drawBatch();
		});
	}
	const ic = el('span', 'aw-icon');
	ic.append(icon(id));
	const info = el('div', 'aw-info');
	const name = el('div', 'aw-name');
	if (tag) name.append(tag);
	name.append(el('span', 'aw-nm', nameOf(id)), el('small', '', `#${id}`));
	info.append(name, el('div', 'aw-meta', sub));
	const act = el('div', 'aw-actions');
	act.append(...actions);
	row.append(ic, info, act);
	ItemTooltip.attach(ic, id);
	ItemTooltip.attach(name, id);
	row.addEventListener('contextmenu', e => itemInfo(id, e));
	return row;
}

function button(text, cls, onClick, title) {
	const b = el('button', `aw-btn ${cls || ''}`, text);
	if (title) b.title = title;
	b.addEventListener('click', e => { e.stopPropagation(); onClick(); });
	return b;
}

function draw() {
	if (!box) return;
	$('.st-enabled').checked = enabled;
	$('.st-kafra').checked = kafra;
	$('.st-kafrainfo').textContent = kafra ? (nearKafra ? 'Perto de uma Kafra: guarda e repõe.' : 'Longe de uma Kafra: espera chegar perto de uma.') : 'Guarda e repõe de qualquer lugar.';
	$('.st-storinfo').textContent = storMax ? `${storagePages().name(storPage)} ${fmt(storUsed)}/${fmt(storMax)}` : '';
	drawStorPick();
	$('.st-n-rules').textContent = String(rules.size);
	$('.st-n-ign').textContent = String(ignores.size);
	box.querySelectorAll('.st-src').forEach(b => b.classList.toggle('on', b.dataset.src === src));
	const q = ($('.st-search').value || '').trim().toLowerCase();
	const match = id => !q || nameOf(id).toLowerCase().includes(q) || String(id) === q.replace(/^#/, '');
	const list = $('.st-list');
	list.replaceChildren();
	shown = [];

	if (src === 'rules') {
		const rows = [...rules.values()].filter(r => match(r.id)).sort((a, b) => a.mode - b.mode || nameOf(a.id).localeCompare(nameOf(b.id)));
		if (!rows.length) list.append(el('div', 'aw-empty', 'Nenhuma regra. Escolha um item na Mochila, no Armazém ou no Catálogo.'));
		for (const r of rows) {
			const tag = el('span', `aw-tag st-tag m${r.mode}${r.active ? '' : ' off'}`, MODE_TAG[r.mode]);
			const row = itemRow(r.id, `${ruleText(r)} · ${SCOPE[r.scope] || ''}${r.active ? '' : ' · pausada'}`, [
				button(r.active ? 'Pausar' : 'Ativar', '', () => saveRule({ ...r, active: !r.active }), r.active ? 'Pausar a regra' : 'Ativar a regra'),
				button('Editar', '', () => openEditor(r.id)),
				button('×', 'danger', () => removeRule(r.id), 'Apagar a regra')
			], tag, true);
			if (!r.active) row.classList.add('off');
			list.append(row);
		}
	} else if (src === 'inv' || src === 'stor') {
		const all = (src === 'inv' ? bag : stor).filter(x => match(x.id) && !ignores.has(x.id));
		const items = drawCats(all);
		ItemGrid.syncControls(SORT);
		const where = src === 'inv' ? 'na mochila' : `em ${storagePages().name(storPage)}`;
		if (!items.length) list.append(el('div', 'aw-empty', all.length ? 'Nada nesta categoria.'
			: src === 'inv' ? 'Nada na mochila (fora o que está equipado).' : `${storagePages().name(storPage)} está vazio.`));
		for (const x of ItemGrid.sortList(items, ItemGrid.sortMode(SORT), itemOf)) {
			const r = rules.get(x.id);
			list.append(itemRow(x.id, `${fmt(x.n)} ${where}${r ? ` · ${ruleText(r)}` : ''}`, [
				button(r ? 'Editar regra' : '+ Regra', r ? '' : 'gold', () => openEditor(x.id, src === 'stor' ? 1 : 0)),
				button('Ignorar', '', () => setIgnore(x.id, true), 'Esconder este item das listas')
			], null, true));
		}
	} else if (src === 'catalog') {
		if (q.length < 2) list.append(el('div', 'aw-empty', 'Digite o nome (ou #id) de qualquer item do jogo.'));
		else for (const it of searchItems(q.replace(/^#/, ''), 60)) {
			const r = rules.get(it.id);
			list.append(itemRow(it.id, r ? ruleText(r) : `#${it.id}`, [button(r ? 'Editar regra' : '+ Regra', r ? '' : 'gold', () => openEditor(it.id, 0))], null, true));
		}
	} else {
		const items = [...ignores].filter(match);
		if (!items.length) list.append(el('div', 'aw-empty', 'Nenhum item ignorado.'));
		for (const id of items) list.append(itemRow(id, 'Escondido das listas de Mochila e Armazém', [button('Voltar a mostrar', '', () => setIgnore(id, false))]));
	}
	if (src !== 'inv' && src !== 'stor') $('.st-cats').hidden = true;
	$('.st-sort').hidden = src !== 'inv' && src !== 'stor';
	drawBatch();
	drawEditor();
}

/** Barra do lote (#385): marcar/desmarcar todos e criar a regra para os marcados. */
function drawBatch() {
	const bar = $('.st-batch');
	bar.hidden = src === 'ignored' || (!shown.length && !picked.size);
	if (bar.hidden) return;
	const over = [...picked].filter(id => rules.has(id)).length;
	const info = el('span', 'st-b-info');
	if (picked.size) {
		info.append(el('b', '', `${fmt(picked.size)} ${picked.size === 1 ? 'marcado' : 'marcados'}`));
		if (over) info.append(` · ${fmt(over)} já ${over === 1 ? 'tem regra (será substituída)' : 'têm regra (serão substituídas)'}`);
	} else {
		info.append('Clique nos itens para marcar e criar a mesma regra para todos.');
	}
	const go = button(picked.size ? `Regra para os marcados (${fmt(picked.size)})` : 'Regra para os marcados', 'gold', () => openBatch(),
		'Abre o editor uma vez e salva a mesma regra para cada item marcado');
	go.disabled = !picked.size;
	bar.replaceChildren(
		button('Marcar todos', '', () => { for (const id of shown) picked.add(id); draw(); }, 'Marca todos os itens desta lista (com a busca e a aba de agora)'),
		button('Desmarcar todos', '', () => { picked.clear(); draw(); }, 'Desmarca tudo, em todas as listas'),
		info, el('span', 'aw-grow'), go);
}

/** Editor para todos os marcados: mesma regra; a página pode ser a casa de cada item. */
function openBatch(from = src === 'stor' ? 'Storage' : '', itens = null) {
	if (!picked.size) return;
	const ids = [...picked];
	const first = rules.get(ids.find(id => rules.has(id)));
	const r = src === 'rules' ? first : null;
	const mode = r ? r.mode : (from === 'Storage' ? 1 : 0);
	editor = { batch: true, ids, itens, fresh: true, touched: false, hint: null, want: r ? String(r.page || 1) : 'auto' };
	$('.st-mode').value = String(mode);
	$('.st-trigger').value = String(r ? r.trigger : (mode === 1 ? 50 : 0));
	$('.st-keep').value = String(r ? r.keep : 0);
	$('.st-rmin').value = String(r?.rmin || (r ? Math.max(1, Math.floor(r.keep / 2)) : 1));
	$('.st-scope').value = String(r ? r.scope : lastScope());
	$('.st-page').value = '';
	fillPages();
	$('.st-active').checked = r ? r.active : true;
	drawEditor();
	$('.st-trigger').focus({ preventScroll: true });
}

/** Página da "casa de cada item" (#359): Guardar = casa (ou onde tem mais); Repor = onde tem mais. */
async function autoPage(id, mode) {
	try {
		const d = await askKafra(`onde ${id}`);
		if (mode !== 1) return d.s || 1;
		let best = 1, most = 0;
		for (const [pg, n] of d.t || []) if (n > most) { most = n; best = pg; }
		return best;
	} catch (_e) {
		return 1;
	}
}

/** Abas de categoria da Mochila/Kafra (ItemCategory) sobre a lista; devolve só os da aba escolhida. */
function drawCats(items) {
	const bar = $('.st-cats');
	const count = new Map();
	const of = new Map(items.map(x => [x.id, categoryOf(x.id)]));
	for (const c of of.values()) count.set(c, (count.get(c) || 0) + 1);
	const tabs = [{ id: '', label: 'Todos' }, ...CATEGORIES];
	bar.hidden = false;
	bar.replaceChildren(...tabs.map(t => {
		const n = t.id ? count.get(t.id) || 0 : items.length;
		const b = el('button', `st-cat${cat[src] === t.id ? ' on' : ''}${n ? '' : ' none'}`);
		b.append(t.label, el('em', '', String(n)));
		b.addEventListener('click', () => { cat[src] = t.id; $('.st-list').scrollTop = 0; draw(); });
		return b;
	}));
	return cat[src] ? items.filter(x => of.get(x.id) === cat[src]) : items;
}

/** Seletor do armazém (aba Armazém): as páginas da barra lateral da Kafra. */
function drawStorPick() {
	const pick = $('.st-storpick');
	pick.hidden = src !== 'stor';
	if (pick.hidden) return;
	const pages = storagePages();
	const sel = $('.st-storsel');
	const want = String(storPage);
	if (sel.dataset.sig !== `${pages.list.join(',')}|${want}`) {
		sel.replaceChildren(...[...new Set([...pages.list, storPage])].map(n => {
			const o = el('option', '', `${n} · ${pages.name(n)}`);
			o.value = String(n);
			return o;
		}));
		sel.dataset.sig = `${pages.list.join(',')}|${want}`;
	}
	sel.value = want;
}

async function chooseStorage(page) {
	if (busy || page === storPage) return;
	busy = true;
	const before = storPage;
	storPage = page;
	status(`Lendo ${storagePages().name(page)}…`);
	try {
		await loadStorage();
		status('');
	} catch (e) {
		storPage = before;
		status(e.message, 'error');
	} finally {
		busy = false;
		draw();
	}
}

function drawEditor() {
	const ed = $('.st-editor');
	ed.hidden = !editor;
	if (!editor) return;
	const id = editor.batch ? editor.ids[0] : editor.id;
	ed.classList.toggle('lote', !!editor.batch);
	if (editor.batch) {
		const repor = Number($('.st-mode').value) === 1, tem = x => ((repor ? stor : bag).find(i => i.id === x)?.n || 0);
		const so = x => ({ ITID: x, IsIdentified: 1, count: tem(x) }), itens = editor.itens || (repor ? editor.ids.map(so) : RegraLote.copias(editor.ids, so));
		RegraLote.grade($('.st-ed-grade'), itens, {
			nota: x => (rules.has(x) ? 'Já tem regra: será substituída' : ''),
			tira: x => { editor.ids = editor.ids.filter(i => i !== x); editor.itens &&= editor.itens.filter(i => Number(i.ITID) !== x); picked.delete(x); drawEditor(); },
		});
		const over = editor.ids.filter(x => rules.has(x)).length;
		$('.st-ed-name').textContent = `Regra para ${editor.itens ? RegraLote.conta(editor.itens.length, editor.ids.length) : RegraLote.plural(editor.ids.length, 'item', 'itens')}`;
		$('.st-ed-sub').textContent = over ? `${fmt(over)} já ${over === 1 ? 'tem regra: ela será substituída' : 'têm regra: elas serão substituídas'}` : 'Nenhum deles tem regra ainda.';
	} else {
		$('.st-ed-name').textContent = nameOf(id);
		const have = bag.find(x => x.id === id)?.n || 0, inStor = stor.find(x => x.id === id)?.n || 0;
		$('.st-ed-sub').textContent = `#${id} · ${fmt(have)} na mochila · ${fmt(inStor)} em ${storagePages().name(storPage)}`;
	}
	const ic = $('.st-ed-icon');
	ic.replaceChildren(icon(id));
	const mode = Number($('.st-mode').value);
	$('.st-l-trigger').firstChild.textContent = mode === 1 ? 'Repor até (na mochila)' : 'Guardar quando tiver mais que';
	$('.st-l-keep').hidden = mode === 1;
	$('.st-l-rmin').hidden = mode !== 2;
	drawHint();
}

function openEditor(id, mode = 0) {
	const r = rules.get(id);
	editor = { id, fresh: !r, touched: false, hint: null, want: r ? (r.page || 1) : 1 };
	$('.st-mode').value = String(r ? r.mode : mode);
	$('.st-trigger').value = String(r ? r.trigger : (mode === 1 ? 50 : 0));
	$('.st-keep').value = String(r ? r.keep : 0);
	$('.st-rmin').value = String(r?.rmin || (r ? Math.max(1, Math.floor(r.keep / 2)) : 1));
	$('.st-scope').value = String(r ? r.scope : lastScope());
	$('.st-page').value = '';
	fillPages();
	$('.st-pin').checked = true;
	$('.st-active').checked = r ? r.active : true;
	drawEditor();
	$('.st-trigger').focus({ preventScroll: true });
	loadHint(id);
}

// ---------------------------------------------------------------------------
// Ações
// ---------------------------------------------------------------------------
async function act(fn, ok) {
	if (busy) return;
	busy = true;
	try {
		await fn();
		await sync();
		if (ok) status(ok, 'ok');
	} catch (e) {
		status(e.message, 'error');
	} finally {
		busy = false;
		draw();
	}
}

const ruleLine = r => `set ${r.id} ${r.trigger} ${r.keep} ${r.active ? 1 : 0} ${r.scope} ${r.mode} ${r.mode === 2 ? r.rmin : 0} ${r.page || 1}`;
function saveRule(r) {
	return act(() => request(ruleLine(r)), 'Regra salva.');
}

function saveEditor() {
	if (!editor) return;
	const num = sel => {
		const v = String($(sel).value || '').trim();
		return /^\d{1,6}$/.test(v) ? Math.min(100000, Number(v)) : NaN;
	};
	const mode = Number($('.st-mode').value);
	const trigger = num('.st-trigger');
	const keep = mode === 1 ? 0 : num('.st-keep');
	const rmin = mode === 2 ? num('.st-rmin') : 0;
	if (!Number.isFinite(trigger) || !Number.isFinite(keep) || !Number.isFinite(rmin)) { status('Use números de 0 a 100000.', 'error'); return; }
	if (mode === 1 && trigger < 1) { status('Repor até: pelo menos 1.', 'error'); return; }
	if (mode === 2 && (rmin < 1 || rmin > trigger)) { status('"Repor até" precisa ser de 1 até o "Guardar quando tiver mais que" (senão guarda e repõe sem parar).', 'error'); return; }
	if (editor.batch) { saveBatch({ trigger, keep, active: $('.st-active').checked, scope: Number($('.st-scope').value), mode, rmin }); return; }
	const page = Number($('.st-page').value) || 1;
	const r = { id: editor.id, trigger, keep, active: $('.st-active').checked, scope: Number($('.st-scope').value), mode, rmin, page };
	const pin = !$('.st-ed-pinbox').hidden && $('.st-pin').checked;
	editor = null;
	if (!pin) { saveRule(r); return; }
	act(async () => {
		await request(ruleLine(r));
		await askKafra(`fixar ${page} ${r.id}`);
	}, `Regra salva. ${nameOf(r.id)} fixado em ${storagePages().name(page)}.`);
}

/** Salva a mesma regra para todos os marcados, num pedido só (#1789). */
async function saveBatch(base) {
	if (busy || !editor?.batch) return;
	const ids = editor.ids.slice();
	const auto = $('.st-page').value === 'auto';
	const fixed = Number($('.st-page').value) || 1;
	editor = null;
	let r = null;
	await act(async () => {
		const onde = new Map();
		for (const id of ids) {
			if (auto) status(`Vendo o depósito de cada item: ${fmt(onde.size + 1)} de ${fmt(ids.length)}…`);
			onde.set(id, auto ? await autoPage(id, base.mode) : fixed);
		}
		status('Salvando…');
		const b = base, corpo = `${b.trigger} ${b.keep} ${b.active ? 1 : 0} ${b.scope} ${b.mode} ${b.mode === 2 ? b.rmin : 0}`;
		r = await RegraLote.gravar('autostore', ids.map(id => `${id}:${onde.get(id)}`), lista => request(`setm ${corpo} ${lista}`),
			um => { const [id, page] = um.split(':').map(Number); return request(ruleLine({ ...base, id, page })); });
		for (const id of ids) if (!r.ids.includes(id)) picked.delete(id);
	});
	if (!r) return;   // o act já mostrou a falha
	const what = `${fmt(r.ok)} ${r.ok === 1 ? 'regra salva' : 'regras salvas'}`;
	if (r.nao) status(`${what}; ${fmt(r.nao)} ${r.nao === 1 ? 'recusada' : 'recusadas'} (${nameOf(r.ids[0])}: ${r.por})`, 'error');
	else status(`${what}.`, 'ok');
}

function removeRule(id) {
	act(() => request(`remove ${id}`), 'Regra apagada.');
}

function setIgnore(id, on) {
	act(() => request(`ignore ${id} ${on ? 1 : 0}`), on ? 'Item escondido das listas.' : 'Item volta a aparecer.');
}

async function refresh(quiet) {
	if (busy) return;
	busy = true;
	try {
		await sync();
		if (!quiet) status('Atualizado.', 'ok');
	} catch (e) {
		if (!quiet) status(`${e.message} Tente de novo (↻).`, 'error');
	} finally {
		busy = false;
		draw();
	}
}

// ---------------------------------------------------------------------------
// Montagem
// ---------------------------------------------------------------------------
const HTML = `
	<div class="aw-head">
		<label class="aw-switch"><input type="checkbox" class="st-enabled"><i></i><span>Guardar e repor automático</span></label>
		<label class="aw-switch"><input type="checkbox" class="st-kafra"><i></i><span>Só perto de uma Kafra</span></label>
		<span class="aw-headinfo st-kafrainfo"></span>
		<span class="aw-grow"></span>
		<span class="aw-headinfo st-storinfo"></span>
		<button class="aw-btn gold st-run" title="Guardar e repor agora, sem esperar o ciclo de 8 s">Executar agora</button>
	</div>
	<div class="aw-sources">
		<button class="aw-src st-src on" data-src="rules">Minhas regras <em class="st-n-rules">0</em></button>
		<button class="aw-src st-src" data-src="inv">Mochila</button>
		<button class="aw-src st-src" data-src="stor">Armazém</button>
		<button class="aw-src st-src" data-src="catalog">Catálogo</button>
		<button class="aw-src st-src" data-src="ignored">Ignorados <em class="st-n-ign">0</em></button>
		<span class="aw-grow"></span>
		<button class="aw-btn st-refresh" title="Atualizar">↻</button>
	</div>
	<div class="aw-bar">
		<input data-ui-search class="aw-search st-search" type="text" placeholder="Buscar por nome ou #id..." spellcheck="false">
		<span class="st-sort" hidden title="Ordenar (lembrado por aba e por armazém)"></span>
		<label class="st-storpick" hidden title="Qual página da Kafra mostrar (não precisa da Kafra aberta)">Armazém<select class="st-storsel"></select></label>
	</div>
	<div class="st-cats" hidden></div>
	<div class="st-batch" hidden></div>
	<div class="aw-list st-list"></div>
	<div class="aw-editor st-editor" hidden>
		<div class="aw-ed-head">
			<span class="aw-ed-icon st-ed-icon"></span>
			<div class="aw-ed-title"><b class="aw-ed-name st-ed-name"></b><small class="aw-ed-sub st-ed-sub"></small></div>
		</div>
		<div class="aw-ed-grade st-ed-grade"></div>
		<div class="aw-ed-fields">
			<label>Ação<select class="st-mode">
				<option value="0">Guardar o excedente</option>
				<option value="1">Repor do armazém</option>
				<option value="2">Guardar e repor</option>
			</select></label>
			<label class="st-l-trigger">Guardar quando tiver mais que<input type="text" class="st-trigger" inputmode="numeric"></label>
			<label class="st-l-keep">Manter na mochila<input type="text" class="st-keep" inputmode="numeric"></label>
			<label class="st-l-rmin" hidden>Repor até (quando tiver menos)<input type="text" class="st-rmin" inputmode="numeric"></label>
			<label title="Página da Kafra onde guardar e de onde repor. Cheia, o item vai para as páginas seguintes (na ordem da barra lateral da Kafra).">Página do armazém<select class="st-page"></select></label>
			<label>Aplicar em<select class="st-scope">
				<option value="2">Este personagem</option>
				<option value="1">Toda a conta</option>
				<option value="0">Global (servidor)</option>
			</select></label>
			<label class="aw-check aw-ed-active"><input type="checkbox" class="st-active" checked> Regra ativa</label>
			<span class="aw-grow"></span>
			<span class="aw-ed-acts"><button class="aw-btn st-ed-cancel">Cancelar</button><button class="aw-btn gold st-ed-save">Salvar regra</button></span>
		</div>
		<div class="st-ed-sugg" hidden>
			<span class="st-ed-star">★ Sugestão</span><span class="st-ed-why"></span>
			<button class="aw-btn st-ed-use" hidden></button>
		</div>
		<label class="aw-check st-ed-pinbox" hidden><input type="checkbox" class="st-pin" checked> <span class="st-ed-pintext"></span></label>
	</div>
	<div class="aw-status st-status"></div>`;

/**
 * Monta a aba dentro de `container` (o .st-body da janela). `askGetter` devolve a ponte de pedidos
 * (a mesma da janela, entregue pelo ExtensionBridge).
 */
export function mountStorePane(container, askGetter, stateListener) {
	box = container;
	getAsk = askGetter;
	if (stateListener) onState = stateListener;
	box.innerHTML = HTML;
	UiTheme.searchAll(box);
	box.querySelectorAll('.st-src').forEach(b => b.addEventListener('click', () => { src = b.dataset.src; editor = null; draw(); }));
	$('.st-refresh').addEventListener('click', () => refresh());
	$('.st-storsel').addEventListener('change', e => chooseStorage(Number(e.target.value) || 1));
	$('.st-scope').addEventListener('change', e => rememberScope(e.target.value));
	ItemGrid.controls(SORT, $('.st-sort'), { sort: true, tools: false });
	$('.st-run').addEventListener('click', () => act(async () => {
		const p = (await request('tick')).split('|');
		const s = Number(p[0]) || 0, r = Number(p[1]) || 0;
		if (p[2] === 'desligado') setEnabled(false);
		status(p[2] ? `Não executou: ${p[2]}.` : (s || r ? `Guardou ${fmt(s)}, repôs ${fmt(r)}.` : 'Nada para guardar ou repor agora.'), p[2] ? 'error' : 'ok');
	}));
	$('.st-enabled').addEventListener('change', e => { setEnabled(e.target.checked); act(() => request(`enabled ${e.target.checked ? 1 : 0}`), e.target.checked ? 'Guardar e repor ligado.' : 'Guardar e repor desligado.'); });
	$('.st-kafra').addEventListener('change', e => act(() => request(`kafra ${e.target.checked ? 1 : 0}`), e.target.checked ? 'Só perto de uma Kafra.' : 'De qualquer lugar.'));
	let typingTimer = 0;
	$('.st-search').addEventListener('input', () => { clearTimeout(typingTimer); typingTimer = setTimeout(draw, 200); });
	$('.st-mode').addEventListener('change', () => {
		if (editor?.hint || editor?.batch) fillPages();
		if (editor?.fresh && !editor.touched) pickSuggested();
		drawEditor();
	});
	$('.st-page').addEventListener('change', () => { if (editor) editor.touched = true; drawHint(); });
	$('.st-ed-use').addEventListener('click', () => {
		const pg = suggestedPage(Number($('.st-mode').value));
		if (!pg || !editor) return;
		editor.touched = true;
		$('.st-page').value = String(pg);
		drawHint();
	});
	$('.st-ed-save').addEventListener('click', saveEditor);
	$('.st-ed-cancel').addEventListener('click', () => { editor = null; drawEditor(); });
	box.querySelectorAll('input, select').forEach(i => i.addEventListener('keydown', e => {
		e.stopPropagation();
		if (e.key === 'Enter' && i.closest('.st-editor')) saveEditor();
		if (e.key === 'Escape' && editor) { editor = null; drawEditor(); }
	}));
}

/** Filtro de Loot (épico 48, #885): texto da regra do item ('' = sem regra). Sem a aba carregada, lê só a lista de regras. */
export async function ruleFor(id) {
	id = Number(id);
	if (loaded) { const r = rules.get(id); return r ? ruleText(r) : ''; }
	const p = String(await request('list')).split('|');
	for (const e of (p[3] || '').split(',').filter(Boolean)) {
		const [rid, trigger, keep, active, mode, scope, rmin, page] = e.split(':').map(Number);
		if (rid === id) return ruleText({ id, trigger, keep, active: active === 1, mode: mode === 1 || mode === 2 ? mode : 0, scope, rmin: rmin || 0, page: page >= 1 && page <= 20 ? page : 1 });
	}
	return '';
}

/**
 * Item solto na janela (arrastado da mochila ou do armazém): abre o editor dele — edição se já
 * tem regra; senão regra nova ("Repor" se veio do armazém, "Guardar" se veio da mochila).
 */
export async function dropItem(id, from) {
	if (!box || !(id > 0)) return;
	if (!loaded) await refresh(true);
	openEditor(id, from === 'Storage' ? 1 : 0);
	const r = rules.get(id);
	status(r ? `Editando a regra de ${nameOf(id)}.` : `Nova regra para ${nameOf(id)}.`, 'ok', false);
}

/** Vários itens arrastados ou marcados na Mochila ou na Kafra (#1789): o editor em lote já com eles. */
export async function dropLote(ids, from, itens = null) {
	if (!box || !ids.length) return;
	// Pelo menu, a janela acabou de abrir e ainda lê as regras: espera, em vez de desistir.
	for (let i = 0; busy && i < 150; i++) await new Promise(r => setTimeout(r, 100));
	if (!loaded) await refresh(true);
	if (busy || !box.isConnected) return;
	picked.clear();
	for (const id of ids) picked.add(id);
	draw();
	openBatch(from, itens);
}

/** A aba ficou visível: carrega na primeira vez e atualiza nas outras. */
export function showStorePane() {
	if (!box) return;
	draw();
	refresh(loaded);
}
