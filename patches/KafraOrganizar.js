/**
 * UI/Components/KafraOrganizar/KafraOrganizar.js — Organizar a Kafra (#243-#246), reformulado na #1015 (#1024-#1030).
 *
 * Abas (kit do tema, WinResize nas bordas e cantos):
 *  - Guardar (#1026). "De onde":
 *      Mochila: três faixas, sempre na mesma ordem. Vai agora (já marcado, agrupado por destino, com a ocupação),
 *      Revisar (por aba: ↓ Guardar, ✋ Deixar, 🗑 Lixo; Shift = sempre) e Ficam (recolhida, no fim, com o motivo).
 *      Clique no item marca/desmarca; clique direito = menu: não guardar desta vez, mandar para outro depósito só desta
 *      vez, sempre guardar em, sempre deixar na mochila, deixar uma quantidade. O selo no canto diz o motivo do destino
 *      (C casa, F fixado, = já tem lá, ↪ trocado por você).
 *      Este depósito / Todos os depósitos / Juntar repetidos: tudo marcado, por destino, com a origem embaixo do item.
 *  - Receita (#1024): Automático / Revisar / Nunca por aba da Mochila; "Fica na mochila" (quantidade por item, com o
 *    Repor do Auto Store como mínimo); automações: guardar ao abrir a Kafra (#1029) e Auto Store pela receita (#1030).
 *  - Casas (#244): o que mora em cada depósito e os itens fixados (#245).
 * Um clique (#1027): `guardarAgora()` (botão Guardar da Mochila, atalho, ao abrir a Kafra) guarda a parte Automática sem
 * abrir a janela, com Desfazer no aviso. Tudo vale com a Kafra fechada (#1025), menos "Este depósito".
 * Menu de item da Mochila e da Kafra: "Deixar na mochila ▸" (#1028, ItemMenu.registrar).
 *
 * Servidor: @kafraui (protocolo em third-party/inventario/.../casas.cpp); executar = pacote do lote
 * (KafraLote.runPlan → lote.cpp). Instalado por scripts/mochila/kafra_organizar.py. Doc: ro-source/KAFRA-PROJECT.md.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemTooltip, { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import ItemMenu from 'UI/Components/ItemMenu/ItemMenu.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import KafraLote from 'UI/Components/KafraLote/KafraLote.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import css from './KafraOrganizar.css?raw';

/** Categorias na ordem dos bits do servidor (e_casa em casas.hpp). */
const CATS = [
	['T1', 'Equipamento de nível 1 a 30 e a caixa T1'], ['T2', 'Equipamento de nível 31 a 60 e a caixa T2'],
	['T3', 'Equipamento de nível 61 a 99 e a caixa T3'], ['T4', 'Equipamento de nível 100 a 150 e a caixa T4'],
	['T5', 'Equipamento de nível 151 a 199 e a caixa T5'], ['T6', 'Equipamento de nível 200 ou mais e a caixa T6'],
	['Sombra', 'Shadow gear'], ['Visual', 'Costume'], ['Consumíveis', 'Cura, uso e cash'], ['Munição', ''], ['Cartas', ''],
	['Pets', 'Ovos, equipamentos de pet e domadores'], ['Etc com preço', 'Etc que o NPC compra'], ['Etc sem preço', 'Etc que o NPC não compra'],
];
const PETS = 11;
/** Nome curto de cada casa (índice = e_casa do servidor); o Auto Store usa na sugestão de depósito (#359). */
export const CASA_NOMES = CATS.map(c => c[0]);
const bit = i => (1 << i) >>> 0;

/** Abas da receita (e_aba em casas.hpp). */
const ABAS = [
	{ nm: 'Consumíveis', em: '🧪', hint: 'Cura, uso, cash e munição' },
	{ nm: 'Equipamentos', em: '⚔️', hint: 'Armas, armaduras e shadow gear' },
	{ nm: 'Costumes', em: '🎩', hint: 'Visual' },
	{ nm: 'Cartas', em: '🃏', hint: '' },
	{ nm: 'Outros', em: '📦', hint: 'Etc, pets e caixas' },
];
const MODOS = [['Automático', 'Vai no clique do Guardar'], ['Revisar', 'Aparece para você escolher'], ['Nunca', 'Nem aparece: fica na mochila']];
const OPC_REPOR = 1, OPC_AO_ABRIR = 2, OPC_AUTO_STORE = 4;
/** Motivo do que fica (e_fica do servidor; 6 = marca do client). */
const FICA = { 1: 'Receita: Nunca', 2: 'Fica na mochila', 3: 'Sem casa e nenhum depósito tem igual', 4: 'A casa está cheia',
	5: 'Favoritos e vinculados', 6: 'Travados e lixo' };
/** Por que vai para lá (Por do servidor). */
const POR = { 1: ['F', 'fix', 'fixado por você: este item sempre vai para este depósito (menu do item → Sempre guardar em)'],
	2: ['C', 'casa', 'casa: o depósito guarda equipamento com esta palavra no nome (aba Casas)'],
	3: ['C', 'casa', 'casa: o depósito guarda esta categoria de item (aba Casas)'],
	4: ['=', 'igual', 'já tem igual lá: o item não tem casa e vai para o depósito que já tem mais dele'] };
/** As categorias (e o nome) que moram no depósito, para explicar a "casa". */
function homeText(page) {
	const h = homeOf(page), cats = CATS.filter((_c, i) => h.cats & bit(i)).map(c => c[0]);
	if (h.name) cats.unshift(`nome "${h.name}"`);
	return cats.join(', ');
}

const win = new GUIComponent('KafraOrganizar', css);
win.render = () => `<div id="KafraOrganizar" class="ui-win">
	<div class="ui-win-title ko-title"><span class="ui-title-text">Organizar a Kafra</span>
		<button class="ui-titlebtn ui-x ko-x" title="Fechar (Esc)">×</button></div>
	<div class="ui-tabs ko-tabs"><button data-tab="go">Guardar</button><button data-tab="rc">Receita</button><button data-tab="homes">Casas</button></div>
	<div class="ko-page" data-page="go">
		<div class="ko-bar">
			<span class="ko-lbl">De onde:</span>
			<div class="ui-seg ko-scope">
				<button data-scope="mochila" title="Guarda a mochila pela receita (vale com a Kafra fechada)">Mochila</button>
				<button data-scope="aberto" title="Manda os itens do depósito aberto para as casas deles (precisa da Kafra aberta)">Este depósito</button>
				<button data-scope="tudo" title="Manda os itens de todos os depósitos para as casas deles">Todos os depósitos</button>
				<button data-scope="juntar" title="Junta os itens iguais espalhados em vários depósitos">Juntar repetidos</button>
			</div>
			<span class="ui-grow"></span>
			<span class="ko-legend"><span title="Casa: o depósito guarda essa categoria de item (ou equipamento com essa palavra no nome). Define na aba Casas."><i class="ko-why casa">C</i>casa (categoria)</span><span title="Fixado por você: esse item sempre vai para esse depósito, seja qual for a categoria. Define no menu do item → Sempre guardar em."><i class="ko-why fix">F</i>fixado (item)</span><span title="Sem casa: vai para o depósito que já tem mais desse item"><i class="ko-why igual">=</i>já tem lá</span><span title="Você trocou o destino só desta vez"><i class="ko-why outro">↪</i>trocado</span></span>
		</div>
		<div class="ko-body ko-plan"></div>
	</div>
	<div class="ko-page" data-page="rc"><div class="ko-body ko-recipe"></div></div>
	<div class="ko-page" data-page="homes">
		<div class="ko-bar"><div class="ui-seg ko-hview"><button data-hview="pages" title="O que mora em cada depósito (categoria e nome). Salva na hora.">Depósitos</button><button data-hview="pins" title="Os itens com &quot;Sempre guardar em&quot;: cada um vai sempre para o depósito escolhido">Itens fixados <span class="c ko-npins">0</span></button></div><span class="ui-grow"></span><button class="ui-btn sm ko-suggest" title="Preenche olhando o que já está em cada depósito">Sugerir pelo conteúdo</button></div>
		<div class="ko-body ko-homes"></div>
	</div>
	<div class="ui-win-foot"><span class="ko-msg" role="status"></span><button class="ui-btn ko-undo" title="Volta o último lote para onde estava">Desfazer</button><button class="ui-btn pri ko-go">Guardar</button></div>
	<div class="ui-dialog ko-ask" hidden><div class="box"><h3>Fica na mochila</h3>
		<div class="ko-ask-item"></div>
		<p class="ko-ask-hint"></p>
		<div class="ko-ask-row"><label>Quantidade que fica <input class="ui-input ko-ask-n" type="text" inputmode="numeric"></label></div>
		<div class="acts"><button class="ui-btn ghost ko-ask-del">Tirar da lista</button><span class="ui-grow"></span><button class="ui-btn ko-ask-no">Cancelar</button><button class="ui-btn pri ko-ask-ok">Salvar</button></div>
	</div></div>
</div>`;

// w / h = largura e altura da janela (0 = padrão do CSS). Antes do WinResize (#1016) o padrão gravado era 720/520.
const prefs = Preferences.get('KafraOrganizar', { x: 260, y: 120, w: 0, h: 0, stayOpen: false }, 1.0);
let resizer = null;
let ask = null;
let homes = null;        // { pages: Map(página -> {cats, name}), pins: Map(item -> página) }
let recipe = null;       // { modos, opcoes, fica: Map(item -> qtd), as: Map(item -> qtd do Auto Store) }
let pagesMap = new Map(); // página -> { id, name, used, max } (do servidor; vale com a Kafra fechada)
let guard = null;        // prévia da mochila: { token, rows, stay, hidden }
let dep = null;          // prévia entre depósitos: { token, scope, rows, sem, cheio }
let busy = false, tab = 'go', scope = 'mochila', armed = 0, highlight = 0, lastAuto = 0;
let stayPick = 0;        // Ficam: motivo escolhido no chip (0 = todos)
let keepFilter = '';     // Receita: filtro da lista "Fica na mochila"
let keepView = 'mine';
let homesView = 'pages'; // Casas: 'pages' = o que mora em cada depósito | 'pins' = itens fixados ("Sempre guardar em")
let pinFilter = '';   // Receita: 'mine' = os que você marcou (mais recente primeiro) | 'auto' = os do Auto Store
/** "21/12 17:40" de um unix (0 = sem data: marcado antes de a data existir). */
const quandoTxt = t => (t ? new Date(t * 1000).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '') : '');

const $ = sel => win.getRoot().querySelector(sel);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const kafra = () => { const st = UIManager.getComponent('Storage'); return st?.__active ? st : null; };
const say = (t, err) => ChatBox.addText(t, err ? ChatBox.TYPE.ERROR : ChatBox.TYPE.INFO, ChatBox.FILTER.PUBLIC_LOG);
const toHex = s => Array.from(new TextEncoder().encode(s), b => b.toString(16).padStart(2, '0')).join('');
const fromHex = h => new TextDecoder().decode(Uint8Array.from(h.match(/../g) || [], x => parseInt(x, 16)));
const keyStop = node => { for (const t of ['keydown', 'keyup', 'keypress']) node.addEventListener(t, e => e.stopPropagation()); };

/** Nome que o jogador deu à página (StoragePages, vale com a Kafra fechada); senão o do servidor. */
const pageName = id => id === 0 ? 'Mochila' : UIManager.getComponent('Storage')?.stPageName?.(id) || pagesMap.get(id)?.name || `Storage ${id}`;
/** Páginas da Kafra na ordem da barra da Kafra, com a ocupação do servidor; as que só o servidor conhece vão no fim. */
function pageList() {
	const order = (UIManager.getComponent('Storage')?.stPages?.()?.list || []).map(p => p.id);
	const ids = [...new Set([...order, ...pagesMap.keys()])].filter(id => !pagesMap.size || pagesMap.has(id));
	return ids.map(id => ({ id, name: pageName(id), used: pagesMap.get(id)?.used || 0, max: pagesMap.get(id)?.max || 0 }));
}
const shortName = id => pageName(id).split(' - ')[0];

/** Rodapé e, com tom (`true`/'bad' = falhou, 'warn', 'ok'), também no alto da janela (UI-PADROES: "Aviso de resultado na janela"). */
function message(text, tone = false) {
	if (!win.__active) return;
	const m = $('.ko-msg');
	m.textContent = text || '';
	m.classList.toggle('err', tone === true || tone === 'bad');
	UiTheme.winResult(win, text, tone === true ? 'bad' : tone);
}
/** A janela está aberta E à vista (a Mochila fechada continua `__active`, só escondida). */
function visible(c) {
	if (!c?.__active) return false;
	const root = c.getRoot?.();
	const box = root?.querySelector?.('.ui-win') || [...(root?.children || [])].find(e => !['STYLE', 'LINK', 'SCRIPT'].includes(e.tagName));
	return !!box && box.getClientRects().length > 0 && getComputedStyle(box).visibility !== 'hidden';
}
/** Aviso na janela à vista (Mochila, Kafra ou esta); sem nenhuma (ex.: atalho), no topo da tela, com os outros avisos. */
function toast(host, text, tone = 'ok', action = null) {
	const target = [host, win].find(visible);
	if (target) { UiTheme.winToast(target, text, tone, 0, action); return; }
	NotifyCenter.aviso({ icon: tone === 'bad' ? '⚠' : '📦', title: tone === 'bad' ? 'Guardar: falhou' : 'Guardar', text: action ? `${text} Clique para ${action.label.toLowerCase()}.` : text,
		click: action ? () => action.run() : undefined });
}

// ---------------------------------------------------------------------------
// Servidor
// ---------------------------------------------------------------------------
async function request(line, timeout = 15000) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask('kafraui', line, timeout)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1));
}
function takeHomes(data) {
	homes = { pages: new Map(), pins: new Map(data.p || []) };
	for (const [page, cats, name] of data.h || []) homes.pages.set(page, { cats, name: fromHex(name) });
	return homes;
}
const loadHomes = async () => takeHomes(await request('casas'));
const homeOf = page => homes?.pages.get(page) || { cats: 0, name: '' };
const hasHomes = () => !!homes && [...homes.pages.values()].some(h => h.cats || h.name);
async function saveHome(page, h) {
	takeHomes(await request(`casa ${page} ${h.cats >>> 0} ${h.name ? toHex(h.name) : '-'}`));
}
function takePages(list) {
	const out = new Map();
	for (const [id, name, used, max] of list || []) out.set(id, { id, name: fromHex(name) || `Storage ${id}`, used, max });
	if (out.size) pagesMap = out;
}
const loadPages = async () => takePages((await request('paginas')).p);
function takeRecipe(d) {
	const f = d.f || [];
	recipe = { modos: d.m >>> 0, opcoes: d.o >>> 0, fica: new Map(f.map(([id, q]) => [id, q])), quando: new Map(f.map(([id, , t]) => [id, t || 0])),
		as: new Map(d.a || []) };
	return recipe;
}
const loadRecipe = async () => takeRecipe(await request('receita'));
const modo = a => (recipe ? (recipe.modos >>> (2 * a)) & 3 : 0);
async function saveRecipe(modos, opcoes) { takeRecipe(await request(`receita ${modos >>> 0} ${opcoes >>> 0}`)); }
/** Fica na mochila: `q` = quantidade (0 = nunca guarda) ou null = tira da lista. */
async function setFica(ids, q) { await inParts(ids, async part => takeRecipe(await request(`fica ${q === null ? '-' : q} ${part}`))); }
/** Quanto fica do item (a lista e, com a opção, o Repor do Auto Store); undefined = nada. */
function keepOf(id) {
	const mine = recipe?.fica.get(id), auto = recipe && (recipe.opcoes & OPC_REPOR) ? recipe.as.get(id) : undefined;
	if (mine === undefined) return auto;
	return auto === undefined ? mine : Math.max(mine, auto);
}
async function basics() {
	const jobs = [];
	if (!homes) jobs.push(loadHomes());
	if (!recipe) jobs.push(loadRecipe());
	jobs.push(loadPages());
	await Promise.all(jobs);
}

/** Um trabalho por vez; erro vai para o rodapé. */
async function work(fn) {
	if (busy) return;
	busy = true;
	sync();
	try { await fn(); } catch (e) { message(e.message, true); }
	busy = false;
	sync();
}

// ---------------------------------------------------------------------------
// Prévias
// ---------------------------------------------------------------------------
const bagCount = id => (Inventory.list || []).reduce((n, it) => n + (it && it.ITID === id && !it.WearState ? it.count || 1 : 0), 0);
/** O item da mochila no índice (o de verdade, para tooltip e marcas); senão um item só com o id. */
function bagItem(index, id, n, refine) {
	const live = Inventory.getItemByIndex?.(index);
	return live?.ITID === id ? live : { ITID: id, IsIdentified: 1, count: n, RefiningLevel: refine };
}

async function loadGuard() {
	const d = await request('guardar', 60000);
	takePages(d.p);
	if (recipe) recipe.modos = d.m >>> 0;
	const marks = globalThis.__itemMarks;
	const g = { token: d.t, rows: [], stay: [], hidden: [] };
	for (const [seq, id, n, refine, index, dst, por, faixa, aba] of d.r) {
		const live = Inventory.getItemByIndex?.(index);
		if (live?.ITID === id && marks?.get?.(live)) {   // travado ou lixo: fica (e vai como recusado)
			g.hidden.push(seq);
			g.stay.push({ index, id, n, refine, motivo: 6 });
			continue;
		}
		g.rows.push({ seq, id, n, refine, index, dst, por, faixa, aba, off: false, dec: '', alt: 0 });
	}
	for (const [index, id, n, motivo] of d.f) g.stay.push({ index, id, n, refine: 0, motivo });
	return g;
}
/** Linhas que vão e as trocas de destino. `pick(r)` decide quem vai (padrão: a janela). */
function edits(g, pick) {
	const off = [...g.hidden], alt = [];
	let n = 0;
	for (const r of g.rows) {
		if (!pick(r)) { off.push(r.seq); continue; }
		n++;
		if (r.alt) alt.push([r.seq, r.alt]);
	}
	return { off, alt, n };
}
const windowPick = r => (r.faixa === 0 ? !r.off : r.dec === 'g');

async function loadDep(which) {
	const d = await request(which === 'juntar' ? 'plano juntar' : `plano organizar ${which}`, 60000);
	const p = { token: d.t, scope: which, rows: [], sem: d.sem, cheio: d.cheio };
	for (const [src, dst, , rows] of d.g)
		for (const [seq, id, n, refine, index] of rows) p.rows.push({ seq, id, n, refine, index, src, dst, off: false, alt: 0 });
	return p;
}

/** Chave de uma linha que sobrevive a uma prévia nova (o número da linha muda). */
const rowKey = r => `${r.src ?? 0}:${r.index}:${r.id}`;
/** Passa as escolhas do jogador (desmarcado, Revisar, trocado) da prévia velha para a nova. */
function carry(old, now) {
	if (!old || !now) return;
	const by = new Map(old.rows.map(r => [rowKey(r), r]));
	for (const r of now.rows) {
		const o = by.get(rowKey(r));
		if (!o) continue;
		r.off = o.off;
		if (o.dec !== undefined) r.dec = o.dec;
		r.alt = o.alt && o.alt !== r.dst ? o.alt : 0;
	}
}

/**
 * Monta a prévia de novo. `quiet` (mochila ou Kafra mudou, depois de guardar): a tela antiga fica até a nova chegar,
 * as escolhas continuam e erro não aparece (tenta de novo na próxima mudança).
 */
async function preview({ quiet = false } = {}) {
	if (quiet && busy) { dirty = true; return; }
	const oldGuard = guard, oldDep = dep, from = scope;
	await work(async () => {
		dirty = false;
		if (!quiet) {
			guard = null; dep = null;
			drawPlan();
			message('Lendo os depósitos…');
		}
		try {
			await basics();
			if (from === 'mochila') { const g = await loadGuard(); carry(oldGuard, g); guard = g; }
			else {
				if (from === 'aberto' && !kafra()) throw Error('Abra a Kafra para organizar o depósito aberto.');
				if (from !== 'juntar' && !hasHomes()) { message('Primeiro diga o que mora em cada depósito.'); show('homes'); return; }
				const p = await loadDep(from);
				if (oldDep?.scope === p.scope) carry(oldDep, p);
				dep = p;
			}
			if (!quiet) message('');
		} catch (e) {
			if (!quiet) throw e;
			dirty = true;   // ex.: um lote em andamento; tenta na próxima mudança
		}
	});
	drawPlan();
}
let dirty = false, refreshT = 0, lastRefresh = 0;
const stale = () => { if (win.__active && tab === 'go') preview({ quiet: true }); else { guard = null; dep = null; } };
/**
 * A mochila, a Kafra ou a página aberta mudou (InventarioPlus.watchItems, StoragePages.setPage). Com a aba Guardar na
 * frente, monta a prévia de novo sem apagar a tela; no máximo a cada 4 s (o bot pega item a cada abate e a prévia lê
 * todos os depósitos). Noutra aba, só marca: a prévia é refeita ao voltar para Guardar.
 */
win.itensMudaram = function (why = '') {
	if (!win.__active || !ask) return;
	if (tab !== 'go') { dirty = true; return; }
	if (why === 'page' && scope === 'mochila') sync();   // "Este depósito" acende ou apaga
	clearTimeout(refreshT);
	const wait = Math.max(why === 'page' ? 400 : 1500, 4000 - (Date.now() - lastRefresh));
	refreshT = setTimeout(function again() {
		if (!win.__active || tab !== 'go') return;
		if (busy || KafraLote.busy()) { refreshT = setTimeout(again, 1000); return; }
		lastRefresh = Date.now();
		preview({ quiet: true });
	}, wait);
};

// ---------------------------------------------------------------------------
// Guardar: desenho
// ---------------------------------------------------------------------------
function whyBadge(slot, r) {
	const p = r.alt ? ['↪', 'outro'] : POR[r.por];
	if (p) slot.append(el('i', `ko-why ${p[1]}`, p[0]));
}
function rowNote(r, kind) {
	const lines = [`Para: ${pageName(r.alt || r.dst)}`];
	if (r.alt) lines.push(`Trocado por você só desta vez (a casa é ${pageName(r.dst)})`);
	else if (POR[r.por]) {
		lines.push(`Por quê: ${POR[r.por][2]}`);
		if (r.por === 2 || r.por === 3) { const t = homeText(r.dst); if (t) lines.push(`${pageName(r.dst)} guarda: ${t}`); }
	}
	if (r.src !== undefined) lines.unshift(`De: ${pageName(r.src)}`);
	const keep = r.src === undefined ? keepOf(r.id) : undefined;
	if (keep !== undefined && keep > 0) lines.push(`Guarda ${r.n}, ficam ${keep} na mochila`);
	if (kind === 'go') lines.push(r.off ? 'Desmarcado: fica desta vez (clique para marcar)' : 'Clique para não guardar desta vez');
	return lines.join('\n');
}
function slotOf(r, kind) {
	const item = r.src === undefined || r.src === 0 ? bagItem(r.index, r.id, r.n, r.refine) : { ITID: r.id, IsIdentified: 1, count: r.n, RefiningLevel: r.refine };
	const slot = ItemSlot.create(item, { count: r.n, note: () => rowNote(r, kind), menu: () => rowMenu(r, kind) });
	whyBadge(slot, r);
	return slot;
}

/** Bloco de um destino: nome, ocupação e os itens. */
function destBlock(page, rows, withFrom) {
	const p = pagesMap.get(page);
	const box = el('div', 'ko-dest'), dn = el('div', 'ko-dn'), grid = el('div', 'ko-grid' + (withFrom ? ' from' : ''));
	const small = el('small'), bar = el('div', 'ui-progress'), fill = el('i'), why = el('small', 'ko-dwhy');
	bar.append(fill);
	// por que cada item vem para cá: a casa (categorias do depósito) ou fixados por você
	const nCasa = rows.filter(r => !r.alt && (r.por === 2 || r.por === 3)).length, nFix = rows.filter(r => !r.alt && r.por === 1).length;
	const nIgual = rows.filter(r => !r.alt && r.por === 4).length, nAlt = rows.filter(r => r.alt).length;
	const parts = [];
	if (nCasa) parts.push(`${nCasa} pela casa${homeText(page) ? ` (${homeText(page)})` : ''}`);
	if (nFix) parts.push(`${nFix} ${nFix === 1 ? 'fixado' : 'fixados'} por você`);
	if (nIgual) parts.push(`${nIgual} já ${nIgual === 1 ? 'tem' : 'têm'} igual aqui`);
	if (nAlt) parts.push(`${nAlt} ${nAlt === 1 ? 'trocado' : 'trocados'} por você`);
	why.textContent = parts.join(' · ');
	why.title = why.textContent;
	dn.append(el('b', '', pageName(page)), small, bar, why);
	dn.title = pageName(page);
	const paint = () => {
		const n = rows.filter(r => !r.off).length;
		small.textContent = p?.max ? `${plural(n, 'item', 'itens')} · ${p.used}/${p.max} ocupados` : plural(n, 'item', 'itens');
		const v = p?.max ? Math.min(100, (p.used / p.max) * 100) : 0;
		fill.style.setProperty('--v', `${v}%`);
		bar.classList.toggle('bad', v > 90);
		box.classList.toggle('off', !n);
	};
	for (const r of rows) {
		const slot = slotOf(r, 'go');
		slot.classList.toggle('off', r.off);
		if (withFrom) slot.append(el('span', 'ko-from', shortName(r.src)));
		slot.addEventListener('click', () => { r.off = !r.off; slot.classList.toggle('off', r.off); paint(); paintGoHead(); sync(); });
		grid.append(slot);
	}
	box.append(dn, grid);
	paint();
	return box;
}
let paintGoHead = () => {};

function band(kind, icon, title, sub) {
	const sec = el('section', `ko-band ${kind}`), head = el('header');
	head.append(el('span', 'ico', icon), el('span', 't', title), el('span', 'sub', sub), el('span', 'ui-grow'));
	sec.append(head);
	return { sec, head };
}

function drawGuard(body) {
	const g = guard;
	// ---- Vai agora
	const go = g.rows.filter(r => r.faixa === 0);
	const a = band('go', '↓', 'Vai agora', 'abas em Automático e fixados');
	const count = el('span', 'n'), all = el('button', 'ui-btn sm ghost ko-all');
	a.head.append(count, all);
	paintGoHead = () => {
		const on = go.filter(r => !r.off).length;
		count.textContent = `${on} de ${plural(go.length, 'item', 'itens')}`;
		all.textContent = on === go.length ? 'Desmarcar todos' : 'Marcar todos';
		all.disabled = !go.length;
	};
	all.addEventListener('click', () => { const on = go.some(r => r.off); for (const r of go) r.off = !on; drawPlan(); });
	const by = new Map();
	for (const r of go) { const k = r.alt || r.dst; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
	if (!by.size) a.sec.append(el('div', 'ko-none', 'Nada em Automático para guardar.'));
	for (const [page, rows] of [...by].sort((x, y) => y[1].length - x[1].length)) a.sec.append(destBlock(page, rows, false));
	paintGoHead();
	body.append(a.sec);

	// ---- Revisar
	const rev = g.rows.filter(r => r.faixa === 1);
	const b = band('rev', '?', 'Revisar', 'você decide; sem escolha, fica');
	const rn = el('span', 'n');
	const paintRev = () => { rn.textContent = `${rev.filter(r => r.dec === 'g').length} guardar · ${rev.filter(r => r.dec === 'l').length} lixo`; };
	b.head.append(rn);
	paintRev();
	const tabs = new Map();
	for (const r of rev) { const t = r.aba ?? 4; if (!tabs.has(t)) tabs.set(t, []); tabs.get(t).push(r); }
	if (!tabs.size) b.sec.append(el('div', 'ko-none', 'Nada para revisar.'));
	for (const [t, rows] of [...tabs].sort((x, y) => x[0] - y[0])) {
		const box = el('div', 'ko-revtab'), h = el('h4');
		const gAll = el('button', 'ui-btn sm ghost', 'Guardar todos'), clear = el('button', 'ui-btn sm ghost', 'Limpar escolhas');
		gAll.addEventListener('click', () => { for (const r of rows) r.dec = 'g'; drawPlan(); });
		clear.addEventListener('click', () => { for (const r of rows) r.dec = ''; drawPlan(); });
		h.append(el('span', '', `${ABAS[t]?.nm || 'Outros'} (${rows.length})`), el('span', 'ui-grow'), gAll, clear);
		const grid = el('div', 'ko-grid');
		for (const r of rows) grid.append(revCard(r, () => { paintRev(); sync(); }));
		box.append(h, grid);
		b.sec.append(box);
	}
	body.append(b.sec);

	// ---- Ficam (recolhida, no fim: só ela cresce)
	const c = band('stay', '•', 'Ficam na mochila', prefs.stayOpen ? 'clique para recolher' : 'clique para ver os itens; ou escolha um motivo abaixo');
	c.head.append(el('span', 'n', plural(g.stay.length, 'item', 'itens')));
	c.head.addEventListener('click', () => { prefs.stayOpen = !prefs.stayOpen; stayPick = 0; prefs.save?.(); drawPlan(); });
	const why = new Map();
	for (const s of g.stay) { if (!why.has(s.motivo)) why.set(s.motivo, []); why.get(s.motivo).push(s); }
	const sum = el('div', 'ko-chips');
	for (const [m, list] of [...why].sort((x, y) => x[0] - y[0])) {
		const chip = el('button', 'ui-chip' + (prefs.stayOpen && stayPick === m ? ' on' : ''));
		chip.type = 'button';
		chip.title = stayPick === m ? 'Mostrar todos os motivos' : `Mostrar só: ${FICA[m] || 'Fica'}`;
		chip.append(el('span', '', FICA[m] || 'Fica'), el('span', 'n', String(list.length)));
		chip.addEventListener('click', () => { stayPick = prefs.stayOpen && stayPick === m ? 0 : m; prefs.stayOpen = true; prefs.save?.(); drawPlan(); });
		sum.append(chip);
	}
	if (!g.stay.length) sum.append(el('span', 'ko-none', 'Nada fica.'));
	c.sec.append(sum);
	if (prefs.stayOpen)
		for (const [m, list] of [...why].sort((x, y) => x[0] - y[0]).filter(([m]) => !stayPick || m === stayPick)) {
			const box = el('div', 'ko-staylist'), grid = el('div', 'ko-grid');
			box.append(el('h4', '', FICA[m] || 'Fica'));
			for (const s of list) {
				const item = bagItem(s.index, s.id, s.n, s.refine);
				const keep = keepOf(s.id);
				grid.append(ItemSlot.create(item, { count: s.n, note: () => (m === 2 && keep !== undefined ? `Ficam ${keep} na mochila (Receita → Fica na mochila)` : FICA[m]), menu: () => stayMenu(s) }));
			}
			box.append(grid);
			c.sec.append(box);
		}
	body.append(c.sec);
}

function revCard(r, onChange) {
	const card = el('div', 'ko-rv'), slot = slotOf(r, 'rev'), ch = el('div', 'ko-ch');
	const paint = () => { card.className = `ko-rv${r.dec ? ` ${r.dec}` : ''}`; };
	const btn = (cls, text, dec, title) => {
		const b = el('button', cls, text);
		b.type = 'button';
		b.title = `${title} (Shift: sempre)`;
		b.addEventListener('click', e => {
			if (e.shiftKey) always(r, dec);
			r.dec = r.dec === dec && !e.shiftKey ? '' : dec;
			paint();
			onChange();
		});
		return b;
	};
	ch.append(btn('bg', '↓', 'g', `Guardar em ${pageName(r.alt || r.dst)}`), btn('bd', '✋', 'd', 'Deixar na mochila'),
		btn('bl', '🗑', 'l', 'Lixo: marca para a venda (Auto Sell e loja) e não guarda'));
	card.append(slot, el('div', 'dst', `→ ${shortName(r.alt || r.dst)}`), ch);
	paint();
	return card;
}
/** Shift no Revisar: guardar = sempre guardar nesse depósito; deixar = sempre fica; lixo = marca de lixo. */
function always(r, dec) {
	if (dec === 'g') pinIds([r.id], r.alt || r.dst).then(() => message(`${itemName(r.id)}: sempre em ${pageName(r.alt || r.dst)} (vai direto na próxima vez).`, 'ok')).catch(e => message(e.message, true));
	if (dec === 'd') keepSet([r.id], 0, null, false);
	if (dec === 'l') markTrash(r);
}
function markTrash(r) {
	const live = Inventory.getItemByIndex?.(r.index);
	const marks = globalThis.__itemMarks;
	if (!live || live.ITID !== r.id || !marks) return;
	if (!marks.isTrash(live)) marks.toggleTrash(live);
	message(`${itemName(r.id)}: marcado como lixo (Auto Sell e loja).`, 'ok');
}

function rowMenu(r, kind) {
	const cur = r.alt || r.dst;
	const other = pageList().filter(p => p.id !== cur && p.id !== r.src);
	return [
		{ title: itemName(r.id) },
		kind === 'go' && { label: r.off ? 'Guardar desta vez' : 'Não guardar desta vez', icon: r.off ? '☑' : '☐', action: () => { r.off = !r.off; drawPlan(); } },
		kind === 'rev' && { label: r.dec === 'g' ? 'Não guardar desta vez' : 'Guardar desta vez', icon: r.dec === 'g' ? '☐' : '☑', action: () => { r.dec = r.dec === 'g' ? '' : 'g'; drawPlan(); } },
		{ label: 'Mandar para (só desta vez)', icon: '↪', submenu: [
			...other.map(p => ({ label: p.name, action: () => { r.alt = p.id === r.dst ? 0 : p.id; r.off = false; if (kind === 'rev') r.dec = 'g'; drawPlan(); } })),
			r.alt && '-', r.alt && { label: `Voltar para ${pageName(r.dst)}`, action: () => { r.alt = 0; drawPlan(); } },
		] },
		'-',
		{ label: 'Sempre guardar em', icon: '📌', submenu: win.pinEntries([r.id], page => setPin(r.id, page)) },
		r.src === undefined && { label: 'Sempre deixar na mochila', icon: '🎒', action: () => keepSet([r.id], 0) },
		r.src === undefined && { label: 'Deixar na mochila só uma quantidade…', icon: '🔢', action: () => win.askKeep(r.id) },
	];
}
function stayMenu(s) {
	const listed = recipe?.fica.has(s.id);
	return [
		{ title: itemName(s.id) },
		{ label: 'Mudar a quantidade que fica…', icon: '🔢', action: () => win.askKeep(s.id) },
		{ label: 'Guardar normalmente (tirar da lista)', icon: '↓', disabled: !listed, hint: listed ? '' : 'Não está na lista "Fica na mochila"', action: () => keepSet([s.id], null) },
		'-',
		{ label: 'Sempre guardar em', icon: '📌', submenu: win.pinEntries([s.id], page => setPin(s.id, page)) },
		s.motivo === 1 && { label: 'Configurar a receita…', icon: '⚙', action: () => show('rc') },
	];
}

function drawDep(body) {
	const p = dep;
	const a = band('go', '↓', 'Vai agora', { aberto: `Do depósito aberto (${pageName(kafra()?.stCurrentPage?.() || 1)})`, tudo: 'De todos os depósitos', juntar: 'Juntar o que está espalhado' }[p.scope] || '');
	const count = el('span', 'n'), all = el('button', 'ui-btn sm ghost ko-all');
	a.head.append(count, all);
	paintGoHead = () => {
		const on = p.rows.filter(r => !r.off).length;
		count.textContent = `${on} de ${plural(p.rows.length, 'item', 'itens')}`;
		all.textContent = on === p.rows.length ? 'Desmarcar todos' : 'Marcar todos';
		all.disabled = !p.rows.length;
	};
	all.addEventListener('click', () => { const on = p.rows.some(r => r.off); for (const r of p.rows) r.off = !on; drawPlan(); });
	const by = new Map();
	for (const r of p.rows) { const k = r.alt || r.dst; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
	if (!by.size) a.sec.append(el('div', 'ko-none', 'Nada para mover: está tudo no lugar.'));
	for (const [page, rows] of [...by].sort((x, y) => y[1].length - x[1].length)) a.sec.append(destBlock(page, rows, true));
	paintGoHead();
	body.append(a.sec);
	const extra = [];
	if (p.sem) extra.push(`${p.sem} sem casa`);
	if (p.cheio) extra.push(`${p.cheio} com a casa cheia`);
	body.append(el('p', 'ko-tip', `Entre depósitos não há receita nem Revisar: o que já está guardado você já escolheu. A origem aparece embaixo de cada item.${extra.length ? ` Ficam onde estão: ${extra.join(', ')}.` : ''}`));
}

function drawPlan() {
	if (!win.__active) return;
	const body = $('.ko-plan'), top = body.scrollTop;
	ItemTooltip.hide();
	body.replaceChildren();
	paintGoHead = () => {};
	if (guard && scope === 'mochila') drawGuard(body);
	else if (dep && dep.scope === scope) drawDep(body);
	else body.append(el('div', 'ui-empty', busy ? 'Lendo os depósitos…' : 'Escolha acima de onde guardar.'));
	body.scrollTop = top;
	sync();
}

// ---------------------------------------------------------------------------
// Executar e desfazer
// ---------------------------------------------------------------------------
function picked() {
	if (scope === 'mochila') return guard ? guard.rows.filter(windowPick).length : 0;
	return dep ? dep.rows.filter(r => !r.off).length : 0;
}
async function execute() {
	const n = picked();
	if (!n) return;
	const g = guard, p = dep;
	await work(async () => {
		message(`Movendo ${plural(n, 'item', 'itens')}…`);
		let text;
		if (scope === 'mochila') {
			const e = edits(g, windowPick);
			text = await KafraLote.runPlan(g.token, e.off, e.n, e.alt, pageName);
		} else {
			const off = p.rows.filter(r => r.off).map(r => r.seq), alt = p.rows.filter(r => !r.off && r.alt).map(r => [r.seq, r.alt]);
			text = await KafraLote.runPlan(p.token, off, n, alt, pageName);
		}
		message(text, KafraLote.last()?.n ? 'ok' : 'warn');
	});
	preview({ quiet: true });   // a lista velha fica até a nova chegar (nada pisca)
}
async function undo(host = win) {
	if (busy || KafraLote.busy()) return;
	busy = true;
	sync();
	try { toast(host, await KafraLote.undoLast(pageName), 'ok'); }
	catch (e) { toast(host, e.message, 'bad'); }
	busy = false;
	guard = null; dep = null;
	sync();
	stale();
}

/**
 * Um clique (#1027): guarda a parte Automática da receita, sem abrir a janela. `inventory` = a Mochila (para "só esta aba",
 * que leva também o Revisar do que está visível); `host` = onde mostrar o aviso.
 */
async function guardarAgora({ host = null, inventory = null, tabOnly = false } = {}) {
	if (busy || KafraLote.busy()) { toast(host, 'Ainda estou movendo o lote anterior; espere terminar.', 'warn'); return; }
	busy = true;
	sync();
	try {
		await basics();
		const g = await loadGuard();
		const visible = r => {
			const live = Inventory.getItemByIndex?.(r.index);
			return live?.ITID === r.id && (inventory?.ipVisible ? inventory.ipVisible(live) : true);
		};
		const e = edits(g, tabOnly ? visible : r => r.faixa === 0);
		const rev = g.rows.filter(r => r.faixa === 1).length;
		const later = !tabOnly && rev ? ` ${plural(rev, 'item fica', 'itens ficam')} para revisar.` : '';
		if (!e.n) { toast(host, (tabOnly ? 'Nada desta aba para guardar.' : 'Nada da parte Automática para guardar.') + later, 'warn'); return; }
		const text = await KafraLote.runPlan(g.token, e.off, e.n, e.alt, pageName);
		const r = KafraLote.last();
		toast(host, text + later, r?.n ? 'ok' : 'warn', r?.undo ? { label: 'Desfazer', run: () => undo(host) } : null);
	} catch (e) {
		toast(host, e.message, 'bad');
	} finally {
		busy = false;
		guard = null;
		sync();
		stale();
	}
}

// ---------------------------------------------------------------------------
// Fica na mochila
// ---------------------------------------------------------------------------
/** Grava o "Fica na mochila" (`q` null = tira) e avisa onde a ação foi feita. */
async function keepSet(ids, q, host = null, reload = true, n = ids.length) {
	try {
		await setFica(ids, q);
		const many = ids.length > 1, name = manyName(ids, n);
		const text = q === null ? `${name}: o Guardar leva de novo.` : q === 0 ? `${name}: sempre ${many ? 'ficam' : 'fica'} na mochila.` : `${name}: ficam ${q} na mochila.`;
		toast(host, text, 'ok');
		if (win.__active && tab === 'rc') drawRecipe();
		if (reload) stale();
	} catch (e) { toast(host, e.message, 'bad'); }
}
let asking = 0;
/** Diálogo da quantidade que fica (na própria janela). */
win.askKeep = async function (id) {
	if (!this.__active) await this.open({ tab: tab === 'go' && guard ? 'go' : 'rc' });
	if (!recipe) try { await loadRecipe(); } catch (e) { message(e.message, true); return; }
	asking = id;
	const box = $('.ko-ask'), input = $('.ko-ask-n'), have = bagCount(id);
	const q = recipe.fica.get(id), auto = recipe.opcoes & OPC_REPOR ? recipe.as.get(id) : undefined;
	const head = $('.ko-ask-item');
	head.replaceChildren(ItemSlot.create(id, { light: true }), el('b', '', itemName(id)));
	$('.ko-ask-hint').textContent = `0 = nunca guarda. Na mochila agora: ${have}.${auto !== undefined ? ` O Repor do Auto Store deixa ${auto}.` : ''}`;
	input.value = String(q ?? (have || 0));
	$('.ko-ask-del').disabled = q === undefined;
	box.hidden = false;
	input.focus({ preventScroll: true });
	input.select();
};
function closeAsk() { const b = $('.ko-ask'); if (b) b.hidden = true; asking = 0; }
function saveAsk(del) {
	const id = asking, n = Math.max(0, parseInt($('.ko-ask-n').value.replace(/\D/g, ''), 10) || 0);
	closeAsk();
	if (id) keepSet([id], del ? null : n, win);
}

// ---------------------------------------------------------------------------
// Receita
// ---------------------------------------------------------------------------
function drawRecipe() {
	if (!win.__active) return;
	const body = $('.ko-recipe'), top = body.scrollTop;
	body.replaceChildren();
	if (!recipe) { body.append(el('div', 'ui-empty', 'Carregando…')); return; }
	const grid = el('div', 'ko-rc');   // ocupa a altura da janela: só a lista "Fica na mochila" estica e rola
	// por aba
	const a = el('div', 'ui-card ko-wide');
	a.append(el('h3', 'ui-sec', 'O que fazer com cada aba da Mochila'));
	const ab = el('div', 'ui-card-body');
	ab.append(el('p', 'ko-tip', 'Automático: vai no clique do Guardar. Revisar: aparece para você escolher. Nunca: nem aparece (fica na mochila). Item com "Sempre guardar em" vai direto, mesmo em Revisar.'));
	ABAS.forEach((t, i) => {
		const row = el('div', 'ko-rrow'), nm = el('div', 'lab'), seg = el('div', 'ui-seg');
		nm.append(el('span', '', t.nm), el('small', '', t.hint));
		MODOS.forEach(([label, hint], v) => {
			const b = el('button', modo(i) === v ? 'on' : '', label);
			b.type = 'button';
			b.title = hint;
			b.addEventListener('click', () => {
				if (modo(i) === v) return;
				const modos = ((recipe.modos & ~(3 << (2 * i))) | (v << (2 * i))) >>> 0;
				work(async () => { await saveRecipe(modos, recipe.opcoes); message(`${t.nm}: ${label}.`, 'ok'); guard = null; }).then(drawRecipe);
			});
			seg.append(b);
		});
		row.append(el('span', 'em', t.em), nm, seg);
		ab.append(row);
	});
	a.append(ab);
	// fica na mochila
	const k = el('div', 'ui-card ko-keepcard');
	k.append(el('h3', 'ui-sec', 'Fica na mochila'));
	const kb = el('div', 'ui-card-body');
	kb.append(el('p', 'ko-tip', 'O Guardar leva só o que passar da quantidade (0 = nunca leva). Vale em qualquer aba, inclusive em Automático, e no Auto Store pela receita.'));
	kb.append(switchRow(!!(recipe.opcoes & OPC_REPOR), 'Usar o "Repor" do Auto Store como mínimo', 'As regras ativas do Auto Store dizem quanto fica',
		on => saveOpt(OPC_REPOR, on)));
	const list = el('div', 'ko-keeps');
	// duas vistas: os que você marcou (o mais recente primeiro) e os que vêm das regras do Auto Store
	const mineIds = [...recipe.fica.keys()].sort((x, y) => (recipe.quando.get(y) || 0) - (recipe.quando.get(x) || 0) || itemName(x).localeCompare(itemName(y)));
	const autoIds = recipe.opcoes & OPC_REPOR ? [...recipe.as.keys()].filter(id => !recipe.fica.has(id)).sort((x, y) => itemName(x).localeCompare(itemName(y))) : [];
	if (keepView === 'auto' && !(recipe.opcoes & OPC_REPOR)) keepView = 'mine';
	const ids = keepView === 'mine' ? mineIds : autoIds;
	const bar = el('div', 'ko-keepbar'), seg = el('div', 'ui-seg ko-keepseg');
	for (const [v, label, n, hint] of [['mine', 'Seus', mineIds.length, 'Os que você marcou para ficar, do mais recente para o mais antigo'],
		['auto', 'Do Auto Store', autoIds.length, recipe.opcoes & OPC_REPOR ? 'Os que ficam pelo "Repor" das regras do Auto Store (mudam lá)' : 'Ligue "Usar o Repor do Auto Store" acima']]) {
		const b = el('button', keepView === v ? 'on' : '');
		b.type = 'button';
		b.title = hint;
		b.disabled = v === 'auto' && !(recipe.opcoes & OPC_REPOR);
		b.append(el('span', '', `${label} `), el('span', 'c', String(n)));
		b.addEventListener('click', () => { if (keepView !== v) { keepView = v; drawRecipe(); } });
		seg.append(b);
	}
	const find = el('input', 'ko-keepfind');
	find.type = 'text';
	find.placeholder = `Filtrar ${plural(ids.length, 'item', 'itens')}…`;
	find.value = keepFilter;
	keyStop(find);
	let findT = 0;
	find.addEventListener('input', () => { clearTimeout(findT); findT = setTimeout(() => { keepFilter = find.value; paintKeeps(); }, 120); });
	bar.append(seg, UiTheme.search ? UiTheme.search(find) : find);
	kb.append(bar);
	const rows = [];
	if (!ids.length) list.append(el('div', 'ko-none', keepView === 'mine' ? 'Nenhum item. Clique direito num item da Mochila ou da Kafra → "Deixar na mochila".' : 'Nenhuma regra ativa do Auto Store deixa itens na mochila.'));
	const none = el('div', 'ko-none', 'Nenhum item com esse nome.');
	const paintKeeps = () => {
		const q = keepFilter.trim().toLowerCase();
		let shown = 0;
		for (const [row, name] of rows) { const on = !q || name.includes(q); row.hidden = !on; shown += on; }
		none.hidden = !rows.length || shown > 0;
	};
	for (const id of ids) {
		const mine = recipe.fica.get(id), auto = recipe.opcoes & OPC_REPOR ? recipe.as.get(id) : undefined;
		const row = el('div', 'ko-keep'), nm = el('div', 'nm');
		const when = quandoTxt(recipe.quando.get(id));
		const sub = mine === undefined ? `do Auto Store (Repor ${auto})` : [when ? `desde ${when}` : 'você', auto !== undefined ? `Auto Store deixa ${auto}` : ''].filter(Boolean).join(' · ');
		nm.append(el('span', '', itemName(id)), el('small', '', sub));
		nm.title = itemName(id);
		const input = el('input', 'ui-input');
		input.type = 'text';
		input.inputMode = 'numeric';
		input.value = String(mine ?? auto);
		input.disabled = mine === undefined;
		input.title = mine === undefined ? 'Muda na regra do Auto Store (ou clique direito no item → Deixar na mochila)' : 'Quantidade que fica (0 = nunca guarda). Enter salva.';
		keyStop(input);
		input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur(); if (e.key === 'Escape') { input.value = String(mine); input.blur(); } });
		input.addEventListener('change', () => {
			const n = Math.max(0, parseInt(input.value.replace(/\D/g, ''), 10) || 0);
			if (n !== mine) keepSet([id], n, win);
		});
		const x = el('button', 'ui-iconbtn ko-x2', '✕');
		x.type = 'button';
		x.title = mine === undefined ? 'Vem do Auto Store' : 'Tirar da lista (o Guardar volta a levar)';
		x.disabled = mine === undefined;
		x.addEventListener('click', () => keepSet([id], null, win));
		row.append(ItemSlot.create(id, { light: true, count: 0 }), nm, input, x);
		list.append(row);
		rows.push([row, itemName(id).toLowerCase()]);
	}
	list.append(none);
	paintKeeps();
	kb.append(list);   // a lista rola sozinha (altura fixa: filtrar não move o botão abaixo)
	const add = el('button', 'ui-btn sm ghost', '+ Adicionar item da mochila');
	add.type = 'button';
	add.title = 'Escolha um item que está na mochila agora';
	add.addEventListener('click', e => addMenu(e));
	kb.append(add);
	k.append(kb);
	// automação
	const au = el('div', 'ui-card');
	au.append(el('h3', 'ui-sec', 'Automação'));
	const ub = el('div', 'ui-card-body');
	ub.append(switchRow(!!(recipe.opcoes & OPC_AO_ABRIR), 'Ao abrir a Kafra, guardar sozinho a parte Automática',
		'Mesmo efeito do clique no Guardar, ao falar com a Kafra. Aviso com Desfazer. O Revisar nunca vai sozinho.', on => saveOpt(OPC_AO_ABRIR, on)));
	ub.append(switchRow(!!(recipe.opcoes & OPC_AUTO_STORE), 'Auto Store guarda pela receita',
		'Com o Auto Store ligado, ele também guarda as abas em Automático, sem regra por item (no máximo a cada 30 s). As regras dele valem antes; "Fica na mochila" vale aqui também. Não guarda com a Kafra aberta.', on => saveOpt(OPC_AUTO_STORE, on)));
	au.append(ub);
	grid.append(a, k, au);
	body.append(grid);
	body.scrollTop = top;
}
function switchRow(on, label, help, change) {
	const row = el('label', 'ko-opt'), sw = el('span', 'ui-switch'), input = el('input'), text = el('div');
	input.type = 'checkbox';
	input.checked = on;
	sw.append(input, el('i'));
	text.append(el('b', '', label), el('small', '', help));
	input.addEventListener('change', () => change(input.checked));
	row.append(sw, text);
	return row;
}
function saveOpt(flag, on) {
	const opcoes = on ? (recipe.opcoes | flag) >>> 0 : (recipe.opcoes & ~flag) >>> 0;
	work(async () => { await saveRecipe(recipe.modos, opcoes); message(on ? 'Ligado.' : 'Desligado.', 'ok'); guard = null; }).then(drawRecipe);
}
function addMenu(e) {
	const seen = new Set(), entries = [];
	for (const it of Inventory.list || []) {
		if (!it || it.WearState || seen.has(it.ITID) || recipe?.fica.has(it.ITID)) continue;
		seen.add(it.ITID);
		entries.push({ label: itemName(it.ITID), item: it, note: String(bagCount(it.ITID)), action: () => win.askKeep(it.ITID) });
	}
	entries.sort((x, y) => x.label.localeCompare(y.label));
	if (!entries.length) { message('Nada na mochila que já não esteja na lista.', 'warn'); return; }
	PopupMenu.open(e.clientX, e.clientY, [{ title: 'Fica na mochila: escolha o item' }, ...entries], { wide: true, search: true, max: 420 });
}

// ---------------------------------------------------------------------------
// Casas
// ---------------------------------------------------------------------------
function drawHomes() {
	if (!win.__active) return;
	const body = $('.ko-homes'), top = body.scrollTop;
	body.replaceChildren();
	win.getRoot().querySelectorAll('[data-hview]').forEach(b => b.classList.toggle('on', b.dataset.hview === homesView));
	$('.ko-npins').textContent = String(homes?.pins.size ?? 0);
	$('.ko-suggest').disabled = busy || homesView !== 'pages';
	if (!homes) { body.append(el('div', 'ui-empty', 'Carregando…')); return; }
	if (homesView === 'pins') { drawPins(body); return; }
	body.append(el('p', 'ko-tip', 'Nome: equipamento com essa palavra no nome (em inglês, ex.: lava) mora aqui, antes do tier. Item sem casa vai para o depósito que já tem igual.'));
	let hl = null;
	for (const p of pageList()) {
		const id = p.id;
		const h = { ...homeOf(id) };
		const row = el('div', 'ko-h' + (id === highlight ? ' hl' : '')), name = el('b', 'nm', pageName(id));
		if (p.max) name.append(el('small', '', `${p.used}/${p.max}`));
		name.title = pageName(id);
		const chips = el('div', 'ko-chips');
		const save = () => work(async () => { await saveHome(id, h); message(`${pageName(id)}: salvo.`, 'ok'); guard = null; dep = null; });
		CATS.forEach(([label, hint], i) => {
			const chip = el('button', 'ui-chip' + (h.cats & bit(i) ? ' on' : ''), label);
			chip.type = 'button';
			chip.title = hint || label;
			chip.addEventListener('click', () => {
				if (busy) return;
				h.cats = (h.cats ^ bit(i)) >>> 0;
				chip.classList.toggle('on', !!(h.cats & bit(i)));
				save();
			});
			chips.append(chip);
		});
		const word = el('input', 'ui-input ko-word');
		word.type = 'text'; word.maxLength = 30; word.placeholder = 'Nome…'; word.value = h.name;
		keyStop(word);
		word.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') { if (e.key === 'Escape') word.value = h.name; word.blur(); } });
		word.addEventListener('change', () => {
			const v = word.value.trim().toLowerCase();
			if (v === h.name) return;
			if (new TextEncoder().encode(v).length > 40) { message('Nome grande demais.', true); return; }
			h.name = v;
			save();
		});
		row.append(name, chips, word);
		body.append(row);
		if (id === highlight) hl = row;
	}
	body.scrollTop = top;
	if (hl) {   // rola só a lista (nunca scrollIntoView: rola o jogo junto)
		body.scrollTop += hl.getBoundingClientRect().top - body.getBoundingClientRect().top - 8;
		highlight = 0;
	}
}

/** Itens fixados ("Sempre guardar em"), agrupados pelo depósito, com busca, troca de depósito e tirar. */
function drawPins(body) {
	body.append(el('p', 'ko-tip', 'Cada item daqui vai sempre para o depósito dele, seja qual for a categoria (vale antes das casas). Para fixar: clique direito num item → "Sempre guardar em".'));
	const find = el('input');
	find.type = 'text';
	find.placeholder = `Filtrar ${plural(homes.pins.size, 'item fixado', 'itens fixados')}…`;
	find.value = pinFilter;
	keyStop(find);
	const box = el('div', 'ko-pinsearch');
	box.append(UiTheme.search ? UiTheme.search(find) : find);
	body.append(box);
	if (!homes.pins.size) { body.append(el('div', 'ui-empty', 'Nenhum item fixado.')); return; }
	const groups = el('div', 'ko-pingroups'), none = el('div', 'ko-none', 'Nenhum item com esse nome.');
	const order = pageList().map(p => p.id);
	const by = new Map();
	for (const [id, page] of homes.pins) { if (!by.has(page)) by.set(page, []); by.get(page).push(id); }
	const pages = [...by.keys()].sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
	const rows = [];
	for (const page of pages) {
		const sec = el('div', 'ko-pingroup'), h = el('h4');
		const ids = by.get(page).sort((x, y) => itemName(x).localeCompare(itemName(y)));
		h.append(el('span', '', pageName(page)), el('span', 'c', ` (${ids.length})`));
		sec.append(h);
		const list = el('div', 'ko-pins');
		for (const id of ids) {
			const pin = el('div', 'ko-pin'), move = el('button', 'ui-btn sm ghost', 'Mudar ▾'), x = el('button', 'ui-iconbtn ko-x2', '✕');
			move.type = 'button'; x.type = 'button';
			move.title = 'Fixar em outro depósito';
			move.addEventListener('click', e => PopupMenu.open(e.clientX, e.clientY, [{ title: `${itemName(id)}: sempre guardar em` }, ...win.pinEntries([id], p => setPin(id, p))]));
			x.title = 'Tirar (o Guardar volta a usar a casa do item)';
			x.addEventListener('click', () => setPin(id, 0));
			pin.append(ItemSlot.create(id, { light: true }), el('span', 'nm', itemName(id)), move, x);
			list.append(pin);
			rows.push([pin, itemName(id).toLowerCase(), sec]);
		}
		sec.append(list);
		groups.append(sec);
	}
	groups.append(none);
	body.append(groups);
	const paint = () => {
		const q = pinFilter.trim().toLowerCase();
		const shown = new Map();
		for (const [pin, name, sec] of rows) { const on = !q || name.includes(q); pin.hidden = !on; shown.set(sec, (shown.get(sec) || 0) + on); }
		for (const [sec, n] of shown) sec.hidden = !n;
		none.hidden = [...shown.values()].some(Boolean);
	};
	let t = 0;
	find.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { pinFilter = find.value; paint(); }, 120); });
	paint();
}

/** Manda uma lista de itens inteira num pedido (ponte por pacote); no chat, em pedaços de 180 letras. */
async function inParts(ids, send) {
	const left = [...new Set(ids)];
	const limit = globalThis.__ponte?.limit?.('kafraui') ?? 0;
	const max = limit > 4000 ? limit - 32 : 180;
	while (left.length) {
		let part = String(left.shift());
		while (left.length && part.length + String(left[0]).length < max) part += `,${left.shift()}`;
		await send(part);
	}
}
/** "Red Potion", "12 itens" ou, com repetidos entre os marcados, "12 itens (8 tipos)". */
const manyName = (ids, n = ids.length) => (ids.length === 1 ? itemName(ids[0]) : `${plural(n, 'item', 'itens')}${n > ids.length ? ` (${ids.length} tipos)` : ''}`);

/** Fixa os itens (ids) num depósito (0 = tira; `n` = quantos marcados) e devolve o texto do resultado; erro = exceção. */
win.pin = async function (ids, page, n = ids.length) {
	const what = manyName(ids, n), many = ids.length > 1;
	try {
		if (!pagesMap.size) await loadPages().catch(() => {});
		if (many && !homes) await loadHomes().catch(() => {});
		// seleção mista: quantos já estavam assim e quantos saíram de outro depósito
		const was = many && homes ? ids.map(id => homes.pins.get(id) || 0) : [];
		const same = was.filter(x => x === page).length, moved = page ? was.filter(x => x && x !== page).length : 0;
		await inParts(ids, async part => takeHomes(await request(`fixar ${page} ${part}`)));
		const extra = [same && (page ? `${same} já ${same === 1 ? 'estava' : 'estavam'}` : `${same} não ${same === 1 ? 'estava' : 'estavam'}`), moved && `${moved} ${moved === 1 ? 'mudou' : 'mudaram'} de depósito`].filter(Boolean).join(', ');
		const text = (page ? `${what}: sempre em ${pageName(page)}` : `${what}: não ${many ? 'estão mais fixados' : 'está mais fixado'}`) + `${extra ? ` (${extra})` : ''}.`;
		say(`Kafra: ${text}`);
		message(text, 'ok');
		return text;
	} catch (e) {
		say(`Kafra: ${e.message}`, true);
		message(e.message, true);
		throw e;
	} finally {
		if (win.__active && tab === 'homes') drawHomes();
		stale();
	}
};
const setPin = (id, page) => win.pin([id], page).catch(() => {});
/** Entradas do menu: os depósitos (✓ onde todos já estão fixados; com vários, "3 de 12" onde só uma parte está) e "Não fixar". */
win.pinEntries = function (ids, choose) {
	if (!homes && ask) loadHomes().catch(() => {});   // a marca aparece na próxima vez
	if (!pagesMap.size && ask) loadPages().catch(() => {});
	const now = homes ? ids.map(id => homes.pins.get(id) || 0) : [];
	const part = page => { const n = now.filter(x => x === page).length; return n && n < now.length ? `${n} de ${now.length}` : ''; };
	return [
		...pageList().map(p => ({ label: p.name, note: part(p.id), checked: now.length > 0 && now.every(x => x === p.id), action: () => choose(p.id) })),
		'-', { label: 'Não fixar', disabled: !!homes && now.every(x => !x), action: () => choose(0) },
		{ label: 'Ver todos os itens fixados…', icon: '📋', action: () => { homesView = 'pins'; win.open({ tab: 'homes' }); } },
	];
};

/** Casas sugeridas pelo que já está em cada depósito: { página: {cats, name} }. */
export function suggest(rows, visible) {
	const out = new Map();
	const list = rows.map(([page, total, counts, word, many]) => ({ page, total, counts, word: fromHex(word), many })).filter(r => visible.includes(r.page));
	const set = page => { if (!out.has(page)) out.set(page, { cats: 0, name: '' }); return out.get(page); };
	// conjunto por nome: quase tudo no depósito começa com a mesma palavra
	for (const r of list) if (r.total >= 10 && r.many >= r.total * 0.9 && r.word.length > 2) set(r.page).name = r.word;
	const named = new Set(out.keys());
	const taken = new Set(named);
	CATS.forEach((_c, i) => {
		const best = list.filter(r => r.counts[i] > 0 && !named.has(r.page)).sort((a, b) => b.counts[i] - a.counts[i])[0];
		if (best) { set(best.page).cats |= bit(i); taken.add(best.page); }
	});
	// pets misturados com outra coisa: um depósito vazio é melhor
	for (const r of list) {
		const h = out.get(r.page), empty = list.find(x => !x.total && !taken.has(x.page));
		if (h && empty && (h.cats & bit(PETS)) && r.counts[PETS] < r.total / 2) {
			h.cats = (h.cats & ~bit(PETS)) >>> 0;
			set(empty.page).cats |= bit(PETS);
			taken.add(empty.page);
		}
	}
	return out;
}
function askSuggest() {
	const b = $('.ko-suggest');
	if (hasHomes() && !armed) {
		b.textContent = 'Confirmar: trocar as casas atuais';
		b.classList.add('armed');
		armed = setTimeout(() => { armed = 0; b.textContent = 'Sugerir pelo conteúdo'; b.classList.remove('armed'); }, 5000);
		return;
	}
	clearTimeout(armed);
	armed = 0;
	b.textContent = 'Sugerir pelo conteúdo';
	b.classList.remove('armed');
	work(async () => {
		message('Lendo os depósitos…');
		if (!pagesMap.size) await loadPages();
		const visible = pageList().map(p => p.id);
		const want = suggest((await request('conteudo', 60000)).c, visible);
		for (const id of visible) {
			const h = want.get(id) || { cats: 0, name: '' }, now = homeOf(id);
			if (h.cats !== now.cats || h.name !== now.name) await saveHome(id, h);
		}
		guard = null; dep = null;
		message('Casas preenchidas. Confira e ajuste o que quiser.', 'ok');
	}).then(drawHomes);
}

// ---------------------------------------------------------------------------
// Janela
// ---------------------------------------------------------------------------
function sync() {
	if (!win.__active) return;
	const go = $('.ko-go'), back = $('.ko-undo'), msg = $('.ko-msg');
	const n = tab === 'go' ? picked() : 0;
	go.disabled = busy || !n;
	go.textContent = n ? `${scope === 'mochila' ? 'Guardar' : 'Mover'} ${n}` : scope === 'mochila' || tab !== 'go' ? 'Guardar' : 'Mover';
	back.disabled = busy || !KafraLote.canUndo();
	if (tab === 'go' && guard && scope === 'mochila' && !busy && !msg.classList.contains('err')) {
		const und = guard.rows.filter(r => r.faixa === 1 && !r.dec).length;
		msg.textContent = und ? `${plural(und, 'item do Revisar sem escolha fica', 'itens do Revisar sem escolha ficam')} na mochila.` : 'Tudo decidido.';
	}
	win.getRoot().querySelectorAll('[data-scope]').forEach(b => {
		b.classList.toggle('on', b.dataset.scope === scope);
		b.disabled = busy || (b.dataset.scope === 'aberto' && !kafra());
	});
	$('.ko-suggest').disabled = busy || homesView !== 'pages';
}
function show(next) {
	tab = next;
	closeAsk();
	const root = win.getRoot();
	root.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
	root.querySelectorAll('[data-page]').forEach(b => b.classList.toggle('on', b.dataset.page === tab));
	if (tab === 'homes') drawHomes();
	else if (tab === 'rc') drawRecipe();
	else drawPlan();
	if (tab !== 'go') $('.ko-msg').textContent = tab === 'rc' ? 'A receita salva na hora, por conta.' : '';
	sync();
}

/** Abre a janela. `tab` = 'go' | 'rc' | 'homes' ('plan' = 'go'); `page` = destaca o depósito nas Casas; `scope` = de onde guardar. */
win.open = async function ({ tab: want = 'go', page = 0, scope: from = '' } = {}) {
	if (want === 'plan') want = 'go';
	if (!this.__active) this.append();
	this.focus?.();
	highlight = page;
	if (from) scope = from;
	message('');
	show(want);
	try { await basics(); } catch (e) { message(e.message, true); return; }
	if (want === 'go' && !hasHomes() && scope !== 'juntar') { show('homes'); message('Comece por "Sugerir pelo conteúdo", ou marque o que mora em cada depósito.'); return; }
	if (tab === 'homes') drawHomes();
	if (tab === 'rc') drawRecipe();
	if (tab === 'go') preview();
};
win.close = function () { ItemTooltip.hide(); this.remove(); };
win.setTransport = fn => { ask = fn; };
win.guardarAgora = guardarAgora;

/** A Kafra abriu (StoragePages.stOnAppend, #1029): com a opção, guarda a parte Automática. */
win.kafraAberta = async function () {
	sync();   // "Este depósito" acende
	if (!ask || busy || Date.now() - lastAuto < 60000) return;
	try { if (!recipe) await loadRecipe(); } catch (_e) { return; }
	if (!(recipe.opcoes & OPC_AO_ABRIR)) return;
	lastAuto = Date.now();
	setTimeout(() => guardarAgora({ host: UIManager.getComponent('Storage') }), 400);   // depois da lista da página chegar
};

/** Botão ▾ do Guardar da Mochila (#1027). */
win.mochilaMenu = function (event, inventory) {
	const tabName = inventory?.getRoot?.()?.querySelector('#InventoryV3 .tabs .selected, #InventoryV3 [data-tabid].on')?.textContent?.trim() || 'esta aba';
	PopupMenu.open(event.clientX, event.clientY, [
		{ title: 'Guardar pela receita' },
		{ label: 'Ver antes de guardar…', icon: '🔍', hint: 'Abre o Organizar com Vai agora, Revisar e Ficam', action: () => win.open({ tab: 'go', scope: 'mochila' }) },
		{ label: `Guardar só esta aba (${tabName})`, icon: '📦', hint: 'Tudo o que está visível nesta aba e na busca, inclusive o que estaria em Revisar', action: () => guardarAgora({ host: inventory, inventory, tabOnly: true }) },
		{ label: 'Revisar os pendentes…', icon: '⚖', action: () => win.open({ tab: 'go', scope: 'mochila' }) },
		'-',
		{ label: 'Configurar a receita…', icon: '⚙', action: () => win.open({ tab: 'rc' }) },
		{ label: 'Desfazer o último lote', icon: '↶', disabled: !KafraLote.canUndo(), hint: KafraLote.canUndo() ? '' : 'Nada para desfazer', action: () => undo(inventory) },
	]);
};

/** Menu do item (#245): "Sempre guardar em ▸". */
win.menuEntry = function (item) {
	if (!item?.ITID || !pageList().length) return null;
	return {
		label: 'Sempre guardar em', icon: '📌', hint: 'O Guardar manda este item para o depósito escolhido',
		submenu: win.pinEntries([item.ITID], page => setPin(item.ITID, page)),
	};
};

/** Menu do item da Mochila e da Kafra (#1028): "Deixar na mochila ▸". */
function keepEntries(item, where) {
	if (!['inventory', 'storage'].includes(where) || !ask) return [];
	const id = Number(item?.ITID) || 0;
	if (!id) return [];
	if (!recipe) loadRecipe().catch(() => {});   // a marca aparece na próxima vez
	const q = recipe?.fica.get(id), auto = recipe && recipe.opcoes & OPC_REPOR ? recipe.as.get(id) : undefined;
	const have = bagCount(id);
	const host = UIManager.getComponent(where === 'inventory' ? 'Inventory' : 'Storage');
	const now = q === undefined ? (auto !== undefined ? `Hoje: ficam ${auto} (Repor do Auto Store)` : 'Hoje: o Guardar leva tudo') : q === 0 ? 'Hoje: nunca guarda' : `Hoje: ficam ${q}`;
	return [{
		label: 'Deixar na mochila', icon: '🎒', hint: 'Quanto o Guardar do Organizar deixa na mochila', submenu: [
			{ title: now },
			{ label: 'Sempre (nunca guardar)', checked: q === 0, action: () => keepSet([id], 0, host) },
			have > 0 && { label: `Só o que tenho agora (${have})`, checked: q === have, action: () => keepSet([id], have, host) },
			{ label: 'Quantidade…', action: () => win.askKeep(id) },
			'-',
			{ label: 'Guardar normalmente (tirar da lista)', disabled: q === undefined, action: () => keepSet([id], null, host) },
		],
	}];
}
/** Vários marcados (#1693): "Sempre" e "Guardar normalmente" servem para todos; quantidade é de um item só. */
function keepMany(sel, where) {
	if (!['inventory', 'storage'].includes(where) || !ask) return [];
	if (!recipe) loadRecipe().catch(() => {});
	const listed = recipe ? sel.ids.filter(id => recipe.fica.has(id)).length : 0, never = recipe ? sel.ids.filter(id => recipe.fica.get(id) === 0).length : 0;
	const of = n => (n && n < sel.ids.length ? `${n} de ${sel.ids.length}` : '');
	return [{
		label: 'Deixar na mochila', icon: '🎒', hint: 'Quanto o Guardar do Organizar deixa na mochila', submenu: [
			{ label: 'Sempre (nunca guardar)', note: of(never), checked: never === sel.ids.length, action: () => keepSet(sel.ids, 0, sel.host, true, sel.n) },
			{ label: 'Guardar normalmente (tirar da lista)', note: of(listed), disabled: !!recipe && !listed, action: () => keepSet(sel.ids, null, sel.host, true, sel.n) },
		],
	}];
}
ItemMenu.registrar(keepEntries, { lugar: 'meio', ordem: 30, varios: keepMany });

/** "Sempre guardar em ▸" para todos os marcados (#1693): um pedido só, resultado na janela onde se clicou. Vale com a Kafra fechada. */
ItemMenu.registrar(null, { lugar: 'meio', ordem: 28, varios: sel => {
	if (!ask || !pageList().length) return [];
	return [{
		label: 'Sempre guardar em', icon: '📌', hint: `O Guardar manda ${sel.ids.length < sel.n ? `estes ${sel.ids.length} tipos de item` : 'estes itens'} para o depósito escolhido`,
		submenu: win.pinEntries(sel.ids, page => win.pin(sel.ids, page, sel.n).then(text => toast(sel.host, text, 'ok'), e => toast(sel.host, e.message, 'bad'))),
	}];
} });

Hotkeys.register({
	id: 'kafra.organizar', label: 'Abrir ou fechar o Organizar a Kafra', module: 'Kafra', group: 'itens', default: null,
	run: () => (win.__active ? win.close() : win.open({ tab: 'go' })),
});
Hotkeys.register({
	id: 'kafra.guardar', label: 'Guardar pela receita (Organizar a Kafra)', module: 'Kafra', group: 'itens', default: null,
	run: () => guardarAgora({ host: UIManager.getComponent('Inventory') }),   // Mochila fechada: aviso no topo da tela
});

win.init = function () {
	this._host.style.left = `${prefs.x}px`;
	this._host.style.top = `${prefs.y}px`;
	this.draggable('.ko-title');
	const root = this.getRoot();
	resizer = WinResize.attach(win, { box: () => $('#KafraOrganizar'), prefs, min: { w: MIN_W, h: MIN_H } });
	root.querySelectorAll('.ko-title button').forEach(b => b.addEventListener('mousedown', e => e.stopPropagation()));
	root.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => {
		message('');
		show(b.dataset.tab);
		if (b.dataset.tab === 'go' && ((!guard && !dep) || dirty)) preview({ quiet: !!(guard || dep) });
	}));
	root.querySelectorAll('[data-scope]').forEach(b => b.addEventListener('click', () => { scope = b.dataset.scope; sync(); preview(); }));
	$('.ko-x').addEventListener('click', () => this.close());
	$('.ko-go').addEventListener('click', execute);
	$('.ko-undo').addEventListener('click', () => undo(win));
	$('.ko-suggest').addEventListener('click', askSuggest);
	root.querySelectorAll('[data-hview]').forEach(b => b.addEventListener('click', () => { if (homesView !== b.dataset.hview) { homesView = b.dataset.hview; drawHomes(); } }));
	$('.ko-ask-ok').addEventListener('click', () => saveAsk(false));
	$('.ko-ask-del').addEventListener('click', () => saveAsk(true));
	$('.ko-ask-no').addEventListener('click', closeAsk);
	$('.ko-ask').addEventListener('mousedown', e => { if (e.target === $('.ko-ask')) closeAsk(); });
	const n = $('.ko-ask-n');
	keyStop(n);
	n.addEventListener('keydown', e => { if (e.key === 'Enter') saveAsk(false); if (e.key === 'Escape') closeAsk(); });
	UiTheme.numMask?.(n, { min: 0, max: 300000 });
	root.querySelectorAll('.ko-body').forEach(b => b.addEventListener('wheel', e => e.stopPropagation()));
};
const MIN_W = 560, MIN_H = 360;
win.onAppend = function () {
	resizer?.apply();
	const r = this._host.getBoundingClientRect();
	this._host.style.left = `${Math.max(0, Math.min(prefs.x, window.innerWidth - r.width))}px`;
	this._host.style.top = `${Math.max(0, Math.min(prefs.y, window.innerHeight - r.height))}px`;
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (!$('.ko-ask').hidden) { closeAsk(); return false; }   // o diálogo fecha antes da janela
	this.close();
	return false;
};
win.onRemove = function () {
	ItemTooltip.hide();
	closeAsk();
	guard = null; dep = null;
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop;
	prefs.save?.();
};

globalThis.__kafraOrganizar = win;
export default UIManager.addComponent(win);
