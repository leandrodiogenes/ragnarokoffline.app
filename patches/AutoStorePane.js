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
import DB from 'DB/DBManager.js';
import ItemInfo from 'UI/Components/ItemInfo/ItemInfo.js';
import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { searchItems } from 'Plugins/Ragnarok/PluginWindows.mjs';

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
let editor = null;         // { id, rule }
const rules = new Map();   // id -> { id, trigger, keep, active, mode, scope, rmin }
const ignores = new Set();
let bag = [];              // [{ id, n }]
let stor = [];             // [{ id, n }]

const $ = s => box?.querySelector(s);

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

function status(text, kind) {
	const s = $('.st-status');
	if (!s) return;
	s.textContent = text || '';
	s.className = `aw-status st-status ${kind || ''}`;
}

function icon(id) {
	const img = el('img');
	img.alt = '';
	const info = DB.getItemInfo(id);
	if (info?.identifiedResourceName) Client.loadFile(`${DB.INTERFACE_PATH}item/${info.identifiedResourceName}.bmp`, url => { if (url) img.src = url; });
	return img;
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
	const [id, n] = e.split(':').map(Number);
	return { id, n };
}).filter(x => x.id > 0);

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
	const s = (await request('storage')).split('|');
	storUsed = Number(s[0]) || 0;
	storMax = Number(s[1]) || 0;
	stor = parseItems(s[2] || '');
	loaded = true;
}

function setEnabled(on) {
	if (on === enabled && loadedState) return;
	enabled = on;
	loadedState = true;
	onState(on);
}
let loadedState = false;

/** Chamado pelo ciclo de 8 s da janela: guarda/repõe e devolve o texto para o chat (ou ''). */
export async function storeTick() {
	if (!getAsk()) return '';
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
// Desenho
// ---------------------------------------------------------------------------
function ruleText(r) {
	const pg = ` · ${storagePages().name(r.page || 1)}`;
	if (r.mode === 1) return `Repõe do armazém até ${fmt(r.trigger)} na mochila${pg}`;
	if (r.mode === 2) return `Guarda o que passar de ${fmt(r.trigger)} (mantém ${fmt(Math.max(r.keep, r.rmin))}) · repõe até ${fmt(r.rmin)}${pg}`;
	return `Guarda o que passar de ${fmt(r.trigger)}, mantém ${fmt(r.keep)}${pg}`;
}
const MODE_TAG = ['GUARDAR', 'REPOR', 'GUARDAR E REPOR'];

function itemRow(id, sub, actions, tag) {
	const row = el('div', 'aw-row st-row');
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
	$('.st-storinfo').textContent = storMax ? `Armazém ${fmt(storUsed)}/${fmt(storMax)}` : '';
	$('.st-n-rules').textContent = String(rules.size);
	$('.st-n-ign').textContent = String(ignores.size);
	box.querySelectorAll('.st-src').forEach(b => b.classList.toggle('on', b.dataset.src === src));
	const q = ($('.st-search').value || '').trim().toLowerCase();
	const match = id => !q || nameOf(id).toLowerCase().includes(q) || String(id) === q.replace(/^#/, '');
	const list = $('.st-list');
	list.replaceChildren();

	if (src === 'rules') {
		const rows = [...rules.values()].filter(r => match(r.id)).sort((a, b) => a.mode - b.mode || nameOf(a.id).localeCompare(nameOf(b.id)));
		if (!rows.length) list.append(el('div', 'aw-empty', 'Nenhuma regra. Escolha um item na Mochila, no Armazém ou no Catálogo.'));
		for (const r of rows) {
			const tag = el('span', `aw-tag st-tag m${r.mode}${r.active ? '' : ' off'}`, MODE_TAG[r.mode]);
			const row = itemRow(r.id, `${ruleText(r)} · ${SCOPE[r.scope] || ''}${r.active ? '' : ' · pausada'}`, [
				button(r.active ? 'Pausar' : 'Ativar', '', () => saveRule({ ...r, active: !r.active }), r.active ? 'Pausar a regra' : 'Ativar a regra'),
				button('Editar', '', () => openEditor(r.id)),
				button('×', 'danger', () => removeRule(r.id), 'Apagar a regra')
			], tag);
			if (!r.active) row.classList.add('off');
			list.append(row);
		}
	} else if (src === 'inv' || src === 'stor') {
		const items = (src === 'inv' ? bag : stor).filter(x => match(x.id) && !ignores.has(x.id));
		if (!items.length) list.append(el('div', 'aw-empty', src === 'inv' ? 'Nada na mochila (fora o que está equipado).' : 'O armazém está vazio.'));
		for (const x of items.sort((a, b) => nameOf(a.id).localeCompare(nameOf(b.id)))) {
			const r = rules.get(x.id);
			list.append(itemRow(x.id, `${fmt(x.n)} ${src === 'inv' ? 'na mochila' : 'no armazém'}${r ? ` · ${ruleText(r)}` : ''}`, [
				button(r ? 'Editar regra' : '+ Regra', r ? '' : 'gold', () => openEditor(x.id, src === 'stor' ? 1 : 0)),
				button('Ignorar', '', () => setIgnore(x.id, true), 'Esconder este item das listas')
			]));
		}
	} else if (src === 'catalog') {
		if (q.length < 2) list.append(el('div', 'aw-empty', 'Digite o nome (ou #id) de qualquer item do jogo.'));
		else for (const it of searchItems(q.replace(/^#/, ''), 60)) {
			const r = rules.get(it.id);
			list.append(itemRow(it.id, r ? ruleText(r) : `#${it.id}`, [button(r ? 'Editar regra' : '+ Regra', r ? '' : 'gold', () => openEditor(it.id, 0))]));
		}
	} else {
		const items = [...ignores].filter(match);
		if (!items.length) list.append(el('div', 'aw-empty', 'Nenhum item ignorado.'));
		for (const id of items) list.append(itemRow(id, 'Escondido das listas de Mochila e Armazém', [button('Voltar a mostrar', '', () => setIgnore(id, false))]));
	}
	drawEditor();
}

function drawEditor() {
	const ed = $('.st-editor');
	ed.hidden = !editor;
	if (!editor) return;
	const id = editor.id;
	$('.st-ed-name').textContent = nameOf(id);
	const have = bag.find(x => x.id === id)?.n || 0, inStor = stor.find(x => x.id === id)?.n || 0;
	$('.st-ed-sub').textContent = `#${id} · ${fmt(have)} na mochila · ${fmt(inStor)} no armazém`;
	const ic = $('.st-ed-icon');
	ic.replaceChildren(icon(id));
	const mode = Number($('.st-mode').value);
	$('.st-l-trigger').firstChild.textContent = mode === 1 ? 'Repor até (na mochila)' : 'Guardar quando tiver mais que';
	$('.st-l-keep').hidden = mode === 1;
	$('.st-l-rmin').hidden = mode !== 2;
}

function openEditor(id, mode = 0) {
	const r = rules.get(id);
	editor = { id };
	$('.st-mode').value = String(r ? r.mode : mode);
	$('.st-trigger').value = String(r ? r.trigger : (mode === 1 ? 50 : 0));
	$('.st-keep').value = String(r ? r.keep : 0);
	$('.st-rmin').value = String(r?.rmin || (r ? Math.max(1, Math.floor(r.keep / 2)) : 1));
	$('.st-scope').value = String(r ? r.scope : 2);
	const pages = storagePages();
	const pageSel = $('.st-page');
	const want = r ? (r.page || 1) : 1;
	pageSel.replaceChildren(...[...new Set([...pages.list, want])].map(n => {
		const o = el('option', '', `${n} · ${pages.name(n)}`);
		o.value = String(n);
		return o;
	}));
	pageSel.value = String(want);
	$('.st-active').checked = r ? r.active : true;
	drawEditor();
	$('.st-trigger').focus();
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

function saveRule(r) {
	return act(() => request(`set ${r.id} ${r.trigger} ${r.keep} ${r.active ? 1 : 0} ${r.scope} ${r.mode} ${r.mode === 2 ? r.rmin : 0} ${r.page || 1}`), 'Regra salva.');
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
	const page = Number($('.st-page').value) || 1;
	const r = { id: editor.id, trigger, keep, active: $('.st-active').checked, scope: Number($('.st-scope').value), mode, rmin, page };
	editor = null;
	saveRule(r);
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
		<label class="aw-searchbox"><i class="aw-lupa"></i><input class="aw-search st-search" type="text" placeholder="Buscar por nome ou #id..." spellcheck="false"></label>
	</div>
	<div class="aw-list st-list"></div>
	<div class="aw-editor st-editor" hidden>
		<div class="aw-ed-head">
			<span class="aw-ed-icon st-ed-icon"></span>
			<div class="aw-ed-title"><b class="aw-ed-name st-ed-name"></b><small class="aw-ed-sub st-ed-sub"></small></div>
		</div>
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
			<button class="aw-btn st-ed-cancel">Cancelar</button>
			<button class="aw-btn gold st-ed-save">Salvar regra</button>
		</div>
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
	box.querySelectorAll('.st-src').forEach(b => b.addEventListener('click', () => { src = b.dataset.src; editor = null; draw(); }));
	$('.st-refresh').addEventListener('click', () => refresh());
	$('.st-run').addEventListener('click', () => act(async () => {
		const p = (await request('tick')).split('|');
		const s = Number(p[0]) || 0, r = Number(p[1]) || 0;
		if (p[2] === 'desligado') setEnabled(false);
		status(p[2] ? `Não executou: ${p[2]}.` : (s || r ? `Guardou ${fmt(s)}, repôs ${fmt(r)}.` : 'Nada para guardar ou repor agora.'), p[2] ? 'error' : 'ok');
	}));
	$('.st-enabled').addEventListener('change', e => act(() => request(`enabled ${e.target.checked ? 1 : 0}`), e.target.checked ? 'Guardar e repor ligado.' : 'Guardar e repor desligado.'));
	$('.st-kafra').addEventListener('change', e => act(() => request(`kafra ${e.target.checked ? 1 : 0}`), e.target.checked ? 'Só perto de uma Kafra.' : 'De qualquer lugar.'));
	let typingTimer = 0;
	$('.st-search').addEventListener('input', () => { clearTimeout(typingTimer); typingTimer = setTimeout(draw, 200); });
	$('.st-mode').addEventListener('change', drawEditor);
	$('.st-ed-save').addEventListener('click', saveEditor);
	$('.st-ed-cancel').addEventListener('click', () => { editor = null; drawEditor(); });
	box.querySelectorAll('input, select').forEach(i => i.addEventListener('keydown', e => {
		e.stopPropagation();
		if (e.key === 'Enter' && i.closest('.st-editor')) saveEditor();
		if (e.key === 'Escape' && editor) { editor = null; drawEditor(); }
	}));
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
	status(r ? `Editando a regra de ${nameOf(id)}.` : `Nova regra para ${nameOf(id)}.`, 'ok');
}

/** A aba ficou visível: carrega na primeira vez e atualiza nas outras. */
export function showStorePane() {
	if (!box) return;
	draw();
	refresh(loaded);
}
