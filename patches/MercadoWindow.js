/**
 * UI/Components/MercadoWindow/MercadoWindow.js — a janela do Mercado Central.
 *
 * O servidor (mod `mercado-central`, npc/mercado.txt) é a autoridade: o livro
 * de ofertas e o Armazém do Mercado ficam no mod store. A janela só mostra e
 * pede, pela ponte dos mods (`@mercado <id> <op>` → `@@reply`):
 *   lista                 tudo o que as lojas abertas vendem, agrupado por item
 *   ofertas <item>        as ofertas de um item (refino, cartas, opções, vendedor)
 *   comprarm <p> <s> <q> <preço>  compra uma oferta -> Armazém do Mercado (recusa se o anúncio passou do preço, #877)
 *   comprarlote <item> <q> <máx>   compra as ofertas mais baratas até q, sem passar de máx (#875)
 *   armazem | sacar <k> <q> | depositar <índice> <q>
 *
 * Duas peças: MercadoIcon (botão flutuante na HUD, à esquerda das Caçadas) e
 * MercadoWindow. Arrastar: da mochila para a grade do Armazém guarda; da grade
 * para a mochila saca (InventoryCommon.onDrop aceita `from: 'MercadoArmazem'`,
 * patch em scripts/mochila/mercado.py).
 *
 * Instalado por scripts/mochila/mercado.py.
 */
import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import Preferences from 'Core/Preferences.js';
import DB from 'DB/DBManager.js';
import InputBox from 'UI/Components/InputBox/InputBox.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import ItemInfo from 'UI/Components/ItemInfo/ItemInfo.js';
import Network from 'Network/NetworkManager.js';
import PACKET from 'Network/PacketStructure.js';
import ItemTooltip, { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemMarks from 'UI/Components/ItemMarks/ItemMarks.js';
import ItemGrid from 'UI/Components/ItemGrid/ItemGrid.js';
import MarketPrices from 'UI/Components/MarketPrices/MarketPrices.js';
import ItemCategory from 'UI/Components/ItemCategory/ItemCategory.js';   // #750: abas iguais às da Mochila/Kafra
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';   // máscara de milhar nos campos de preço
import MercadoItem from './MercadoItem.js';
import MercadoAdmin from './MercadoAdmin.js';   // #725: Ajustes em seções   // #722: mercado do item (preço por dia, ordens, histórico)
import { item as clientItem, itemIcon } from 'Plugins/Ragnarok/PluginWindows.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import Session from 'Engine/SessionStorage.js';
import MercadoAvisos from './MercadoAvisos.js';   // #777: aviso de venda
import html from './MercadoWindow.html?raw';
import css from './MercadoWindow.css?raw';

const CMD = 'mercado';
const MercadoWindow = new GUIComponent('MercadoWindow', css);
MercadoWindow.render = () => html;
const position = Preferences.get('MercadoWindow', { x: 220, y: 90 }, 1.0);
// Tamanho: o padrão é também o mínimo. `ord` = fração da altura que as ordens
// de compra ocupam na aba Vender (acompanha a janela quando ela cresce).
const SIZE = { w: 900, h: 560, maxW: 3000, maxH: 1600 };
if (!position.w) position.w = SIZE.w;
if (!position.h) position.h = SIZE.h;
if (!position.ord) position.ord = 0.3;
if (!position.aiRes) position.aiRes = 200;
if (!position.catW) position.catW = 150;   // largura da lista de categorias (Comprar)   // altura do resultado da busca (Admin > Preço de itens)

const CATS = [
	[0, 'Todos'], [1, 'Armas'], [2, 'Equipamentos'], [3, 'Acessórios'], [5, 'Cartas'],
	[6, 'Consumíveis'], [7, 'Materiais'], [8, 'Munição'], [4, 'Costume'], [9, 'Pets']
];
const PER_PAGE = 60;   // rolagem infinita: quantos itens entram por vez

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
let ask = null;
let keepOpen = false;
let tab = 'comprar';
let lista = [];            // [{ id, min, qty, offers, rmin, rmax, cat, var }]
let cat = 0;
let page = 0;   // 0 = voltar ao topo no próximo drawRows (filtro mudou); a lista mostra `limite` itens
let limite = PER_PAGE, listaAtual = [];
let detail = 0;            // item aberto no detalhe (0 = lista)
let offers = [];
let wh = [];               // [{ key, item }]
let whMax = 0;
let busy = false;

const root = () => MercadoWindow.getRoot();
const $ = s => root()?.querySelector(s);
const fmt = n => Number(n || 0).toLocaleString('pt-BR');
// #757: ordenar por nome com um Collator reaproveitado (DESEMPENHO.md), não localeCompare a cada comparação
const nomeCmp = new Intl.Collator().compare;

function el(tag, className, text) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

/**
 * Rodapé da janela e, para resultado de ação (`ok`, `error`, `warn`), também um aviso no alto da janela (`UiTheme.winToast`):
 * o rodapé sozinho passava despercebido (#781). Sem tipo ("Carregando…", "N itens à venda") fica só no rodapé.
 */
function message(text, kind) {
	const s = $('.mw-status');
	if (s) {
		s.textContent = text || '';
		s.className = `mw-status ${kind || ''}`;
	}
	if (text && ['ok', 'error', 'warn'].includes(kind)) UiTheme.winToast(MercadoWindow, text, kind);   // UI-PADROES: "Aviso de resultado na janela"
}

function baseName(id) {
	return clientItem(id)?.name || DB.getItemInfo(id)?.identifiedDisplayName || `Item #${id}`;
}

function iconBox(id, className = 'mw-icon') {
	const box = el('span', className);
	const img = el('img');
	img.alt = '';
	itemIcon(id).then(url => { if (url) img.src = url; });
	box.append(img);
	return box;
}

/** "id.valor.param/..." -> Options[1..5] como o client guarda. */
function parseOptions(text) {
	const out = [];
	for (let i = 1; i <= 5; i++) out[i] = { index: 0, value: 0, param: 0 };
	String(text || '').split('/').filter(Boolean).slice(0, 5).forEach((o, i) => {
		const [index, value, param] = o.split('.').map(Number);
		out[i + 1] = { index, value, param };
	});
	return out;
}

/** O item como o inventário o guarda (nome com refino/cartas, tooltip). */
function asClientItem(id, refine, attr, cards, opts, count, type) {
	return {
		ITID: id, IsIdentified: 1, IsDamaged: 0, count: count || 1,
		RefiningLevel: refine || 0, attribute: attr || 0,
		slot: { card1: cards[0] || 0, card2: cards[1] || 0, card3: cards[2] || 0, card4: cards[3] || 0 },
		Options: parseOptions(opts), type: Number.isFinite(type) ? type : DB.getItemInfo(id)?.type
	};
}

// categoria do mercado -> tipo de item do client (1 arma, 2/3/4 equip, 5 carta,
// 6 consumível, 7 material, 8 munição, 9 pet)
const CAT_TYPE = { 1: 5, 2: 4, 3: 4, 4: 4, 5: 6, 6: 2, 7: 3, 8: 10, 9: 7 };
function typeFromCat(id) {
	const hit = lista.find(x => x.id === id) || catalog?.find(x => x.id === id);
	if (hit && CAT_TYPE[hit.cat] !== undefined) return CAT_TYPE[hit.cat];
	const t = DB.getItemInfo(id)?.type;
	return Number.isFinite(t) ? t : 3;
}

/** Clique direito: a janela de detalhe do próprio jogo (como no inventário/Kafra). */
function itemInfo(item, event) {
	event?.preventDefault?.();
	event?.stopImmediatePropagation?.();
	ItemTooltip.hide();
	let it = typeof item === 'number' ? { ITID: item, IsIdentified: 1, count: 1 } : item;
	// O detalhe nativo só mostra o botão "View" (ilustração) de carta quando o
	// item vem com o tipo 6. A categoria do mercado diz o tipo quando falta.
	if (!Number.isFinite(it?.type)) it = Object.assign({}, it, { type: typeFromCat(it?.ITID) });
	if (!it?.ITID || !DB.getItemInfo(it.ITID)) return;
	if (ItemInfo.uid === it.ITID && ItemInfo.__active) { ItemInfo.remove(); return; }
	ItemInfo.append();
	ItemInfo.uid = it.ITID;
	ItemInfo.setItem(it);
}

// Fila: um pedido por vez, com um respiro entre eles. Vários @mercado colados
// (lista + preços + saldo...) podiam se perder no caminho e virar "no answer".
let queue = Promise.resolve();
function request(line, timeout = 15000) {
	if (!ask) return Promise.reject(new Error('Servidor indisponível.'));
	const run = queue.then(async () => {
		const t0 = performance.now();
		try {
			const out = String(await ask(CMD, line, timeout));
			const ms = Math.round(performance.now() - t0);
			if (ms > 2000) console.warn(`[Mercado] @mercado ${line.split(' ')[0]} respondeu em ${ms} ms`);
			return out;
		} catch (e) {
			// diz QUAL pedido ficou sem resposta (diagnóstico)
			throw new Error(`Sem resposta do servidor para "${line.split(' ')[0]}" em ${Math.round(timeout / 1000)} s. Tente de novo.`);
		} finally { await new Promise(r => setTimeout(r, 80)); }
	});
	queue = run.catch(() => {});   // uma falha não trava a fila
	return run;
}

function setSide(zeny, used, max) {
	if (zeny !== undefined && $('.mw-zeny')) $('.mw-zeny').textContent = `${fmt(zeny)} z`;
	if (used !== undefined && $('.mw-wh')) {
		whMax = max;
		$('.mw-wh').textContent = `${fmt(used)} / ${fmt(max)}`;
		$('.mw-whbar i').style.width = `${max ? Math.min(100, used * 100 / max) : 0}%`;
	}
}

// ---------------------------------------------------------------------------
// Comprar
// ---------------------------------------------------------------------------
/** 3725 -> "1h02" / 300 -> "5 min". */
function dur(sec) {
	sec = Math.max(0, Math.round(sec));
	if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))} min`;
	const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
	return `${h}h${String(m).padStart(2, '0')}`;
}
let lojas = { open: 0, nextAt: 0, cycle: 0 };
let lojasTimer = 0;
function drawLojas() {
	if (!$('.mw-lojas')) return;
	$('.mw-lojas').textContent = `${fmt(lojas.open)} abertas`;
	const left = (lojas.nextAt - Date.now()) / 1000;
	$('.mw-lojas-next').textContent = `${left > 0 ? `próxima troca em ${dur(left)}` : 'trocando agora'}${lojas.cycle ? ` · cada loja fica ~${dur(lojas.cycle)} aberta` : ''}`;
}

async function refreshLista(quiet) {
	if (!quiet) message('Carregando o mercado...');
	try {
		const p = (await request('lista')).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida.');
		setSide(+p[1], +p[2], +p[3]);
		lojas = { open: +p[5] || 0, nextAt: Date.now() + (+p[6] || 0) * 1000, cycle: +p[9] || 0 };
		drawLojas();
		const nav = $('.mw-nav-admin');
		if (nav) nav.hidden = p[7] !== '1';
		if (p[8] !== undefined) {
			meus.saldo = +p[8];
			for (const s2 of ['.mw-saldo', '.mw-saldo2']) if ($(s2)) $(s2).textContent = `${fmt(meus.saldo)} z`;
		}
		lista = (p[4] || '').split(';').filter(Boolean).map(r => {
			const c = r.split(',').map(Number);
			return { id: c[0], min: c[1], qty: c[2], offers: c[3], rmin: c[4], rmax: c[5], cat: c[6], var: c[7] ? (c[7] - 1000) / 10 : 0, sub: c[8] || 0 };
		});
		if (!quiet) message(`${fmt(lista.length)} itens à venda em ${fmt(lista.reduce((s, x) => s + x.offers, 0))} ofertas.`);
		if ($('.mw-showall')?.checked) await loadCatalog();
		drawCats();
		drawRows();
	} catch (e) { message(e.message, 'error'); }
}

// "Sem oferta": o catálogo inteiro do mercado (~22 mil itens, base + mods) vem
// UMA vez por sessão como ids + categoria (`catids`, ~90 KB); a busca roda aqui,
// com os nomes do client (os que o jogador vê, que às vezes diferem do item_db
// do servidor). O preço só é pedido para os itens da página (`precos`).
let catalog = null;          // [{ id, cat }]
let catalogLoading = null;
const priceCache = new Map();  // id -> preço de mercado
async function loadCatalog() {
	if (catalog) return;
	if (!catalogLoading) {
		catalogLoading = (async () => {
			message('Carregando o catálogo do mercado (uma vez por sessão)...');
			const p = (await request('catids', 60000)).split('|');
			if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida.');
			const deltas = (p[1] || '').split(',');
			const cats = p[2] || '';
			const subs = p[3] || '';
			const out = [];
			let id = 0;
			for (let i = 0; i < deltas.length; i++) {
				id += +deltas[i];
				if (DB.getItemInfo(id)) out.push({ id, cat: +cats[i], sub: parseInt(subs[i] || '0', 36) || 0 });   // só o que o client conhece
			}
			catalog = out;
			message(`${fmt(out.length)} itens no catálogo do mercado.`);
		})().catch(e => { catalogLoading = null; message(e.message, 'error'); });
	}
	await catalogLoading;
}
async function refreshCatalog() {
	if (!$('.mw-showall')?.checked) return;
	await loadCatalog();
	drawCats();
	drawRows();
}

/** Busca por termos: "sea rig" acha o que tem "sea" E "rig" em qualquer parte. */
function terms(text) { return String(text || '').toLowerCase().split(/\s+/).filter(Boolean); }
function matches(name, t) {
	if (!t.length) return true;
	const n = String(name || '').toLowerCase();
	return t.every(w => n.includes(w));
}

/**
 * Preço de mercado dos itens "sem oferta" da página (20 por pedido). Só pede
 * depois que a busca para de mudar (400 ms), e um id que falhou só é pedido de
 * novo depois de 1 min: antes, uma falha redesenhava a lista, que pedia de novo,
 * num laço de "no answer" a cada 15 s.
 */
let priceAsking = false;
let priceTimer = 0;
const priceFailedAt = new Map();   // id -> quando falhou
const pricePend = new Set();
function fetchPrices(ids) {
	for (const id of ids) pricePend.add(id);
	clearTimeout(priceTimer);
	priceTimer = setTimeout(() => { const v = [...pricePend]; pricePend.clear(); doFetchPrices(v); }, 400);
}
async function doFetchPrices(ids) {
	const now = Date.now();
	const need = ids.filter(id => !priceCache.has(id) && !(now - (priceFailedAt.get(id) || 0) < 60000));
	if (!need.length || priceAsking) return;
	priceAsking = true;
	let got = false;
	for (let i = 0; i < need.length; i += 20) {
		const chunk = need.slice(i, i + 20);
		try {
			const p = (await request(`precos ${chunk.join(',')}`, 20000)).split('|');
			if (p[0] !== 'ok') throw Error('');
			for (const r of (p[1] || '').split(';').filter(Boolean)) {
				const [id, price] = r.split(',').map(Number);
				priceCache.set(id, price);
				MarketPrices.set(id, price);   // #209: as outras grades ordenam por ele
			}
			for (const id of chunk) if (!priceCache.has(id)) priceCache.set(id, 0);
			got = true;
		} catch (e) {
			for (const id of chunk) priceFailedAt.set(id, Date.now());   // sem preço: fica "…"
		}
	}
	priceAsking = false;
	if (got) precosChegaram(need);
}
/** #757: preço que chegou troca só o texto das linhas "sem oferta" já desenhadas (antes refazia todas as linhas
 *  roladas). A ordem por preço se acerta no próximo filtro/ordenação: linha não pula embaixo do mouse. */
const semOfertaEl = new Map();   // id -> elemento do preço da linha "sem oferta" na tela
const precoSemOferta = P => (Number.isFinite(P) ? `~${fmt(P)} z` : '…');
function precosChegaram(ids) {
	for (const id of ids) {
		if (!priceCache.has(id)) continue;
		const P = priceCache.get(id);
		const span = semOfertaEl.get(id);
		if (span) span.textContent = precoSemOferta(P);
	}
	const set = new Set(ids);
	for (const x of listaAtual) if (x.none && set.has(x.id) && priceCache.has(x.id)) x.min = priceCache.get(x.id);
}

// Subcategorias (código 1..n por categoria; a ORDEM bate com SUBS do
// ro-source/mercado/tools/gerar_npc.py, que grava $@mci_sub no servidor).
const SUBS = {
	1: ['Adagas', 'Espadas', 'Espadas de 2 mãos', 'Lanças', 'Lanças de 2 mãos', 'Machados', 'Machados de 2 mãos', 'Maças',
		'Maças de 2 mãos', 'Cajados', 'Cajados de 2 mãos', 'Arcos', 'Soqueiras', 'Instrumentos', 'Chicotes', 'Livros',
		'Katares', 'Pistolas', 'Rifles', 'Metralhadoras', 'Escopetas', 'Lança-granadas', 'Shurikens Huuma'],
	2: ['Topo', 'Meio', 'Baixo', 'Armaduras', 'Escudos', 'Capas', 'Calçados'],
	4: ['Topo', 'Meio', 'Baixo', 'Capas'],
	5: ['Arma', 'Armadura', 'Escudo', 'Capa', 'Calçado', 'Chapéu', 'Acessório', 'Vários'],
	6: ['Cura', 'Usáveis', 'Uso com atraso', 'Cash'],
	8: ['Flechas', 'Balas', 'Granadas', 'Kunais', 'Balas de canhão', 'Shurikens', 'Arremesso'],
	9: ['Ovos', 'Acessórios de pet']
};
let subcat = 0;   // 0 = todas as subcategorias da categoria

// Favoritos do Comprar (por conta do client, nas Preferences). cat -1 = ★ Favoritos.
const favPref = Preferences.get('MercadoFav', { ids: [] }, 1.0);
const favs = new Set(favPref.ids || []);
function toggleFav(id) {
	if (favs.has(id)) favs.delete(id); else favs.add(id);
	favPref.ids = [...favs];
	favPref.save?.();
}
function favStar(id) {
	const b = el('button', `mw-star${favs.has(id) ? ' on' : ''}`, favs.has(id) ? '★' : '☆');
	b.title = favs.has(id) ? 'Tirar dos favoritos' : 'Marcar como favorito';
	b.addEventListener('click', e => {
		e.stopPropagation();
		toggleFav(id);
		if (cat === -1) { drawCats(); drawRows(); } else { b.classList.toggle('on', favs.has(id)); b.textContent = favs.has(id) ? '★' : '☆'; drawCats(); }
	});
	return b;
}

function inCat(x) {
	if (cat === -1) return favs.has(x.id);
	if (cat && x.cat !== cat) return false;
	return !subcat || x.sub === subcat;
}

function filtered() {
	const t = terms($('.mw-search')?.value);
	const onlyRef = $('.mw-onlyref')?.checked;
	let base = lista;
	// "Sem oferta" (ou favoritos sem oferta, com o catálogo já carregado)
	if (catalog && ($('.mw-showall')?.checked || cat === -1)) {
		const have = new Set(lista.map(x => x.id));
		const extra = [];
		for (const c of catalog) {
			if (have.has(c.id) || onlyRef || !inCat(c)) continue;
			if (!matches(baseName(c.id), t)) continue;
			const P = priceCache.get(c.id);
			extra.push({ id: c.id, min: P === undefined ? NaN : P, qty: 0, offers: 0, rmin: 0, rmax: 0, cat: c.cat, sub: c.sub, var: 0, none: true });
		}
		base = lista.concat(extra);
	}
	let out = base.filter(x => inCat(x) && (!onlyRef || x.rmax > 0) && (x.none || matches(baseName(x.id), t)));
	const sort = $('.mw-sort')?.value || 'preco';
	const num = (v, d) => (Number.isFinite(v) ? v : d);   // sem preço ainda: vai para o fim
	const by = {
		preco: (a, b) => num(a.min, Infinity) - num(b.min, Infinity),
		precod: (a, b) => num(b.min, -1) - num(a.min, -1),
		nome: (a, b) => nomeCmp(baseName(a.id), baseName(b.id)),
		nomed: (a, b) => nomeCmp(baseName(b.id), baseName(a.id)),
		estoque: (a, b) => b.qty - a.qty,
		estoquea: (a, b) => a.qty - b.qty,
		var: (a, b) => b.var - a.var,
		vard: (a, b) => a.var - b.var
	}[sort];
	out.sort(by);
	return out;
}

function drawCats() {
	const box = $('.mw-cats');
	if (!box) return;
	box.textContent = '';
	const all = $('.mw-showall')?.checked && catalog;
	const inLista = new Set(lista.map(x => x.id));
	const count = pred => lista.filter(pred).length + (all ? catalog.filter(c => !inLista.has(c.id) && pred(c)).length : 0);
	const pick = (code, sc) => {
		if (detail) closeDetail();   // trocar de categoria sai do detalhe de ofertas
		cat = code; subcat = sc; page = 0;
		if (cat === -1 && !catalog) loadCatalog().then(() => { drawCats(); drawRows(); });
		drawCats(); drawRows();
	};
	// ★ Favoritos
	const fb = el('button', `mw-cat fav${cat === -1 ? ' on' : ''}`);
	fb.append(el('span', '', '★ Favoritos'), el('em', '', fmt(favs.size)));
	fb.addEventListener('click', () => pick(-1, 0));
	box.append(fb);
	for (const [code, label] of CATS) {
		const n = code ? count(x => x.cat === code) : count(() => true);
		if (code && !n) continue;
		const b = el('button', `mw-cat${cat === code && !subcat ? ' on' : ''}`);
		b.append(el('span', '', label), el('em', '', fmt(n)));
		b.addEventListener('click', () => pick(code, 0));
		box.append(b);
		// subcategorias da categoria aberta
		if (cat === code && SUBS[code]) {
			SUBS[code].forEach((sl, i) => {
				const sn = count(x => x.cat === code && x.sub === i + 1);
				if (!sn) return;
				const sb = el('button', `mw-cat sub${subcat === i + 1 ? ' on' : ''}`);
				sb.append(el('span', '', sl), el('em', '', fmt(sn)));
				sb.addEventListener('click', () => pick(code, i + 1));
				box.append(sb);
			});
		}
	}
}

function varCell(v) {
	const s = el('span', v > 0.05 ? 'up' : v < -0.05 ? 'down' : 'flat');
	s.textContent = v > 0.05 ? `▲ ${v.toFixed(1)}%` : v < -0.05 ? `▼ ${Math.abs(v).toFixed(1)}%` : '—';
	return s;
}

function drawRows() {
	const box = $('.mw-rows');
	if (!box) return;
	const all = filtered();
	listaAtual = all;
	// filtro/ordem mudou (page = 0): volta ao topo com o primeiro lote; senão (preços chegaram, lista atualizou) mantém o que já rolou
	const topo = page === 0;
	if (topo) limite = PER_PAGE;
	page = 1;
	const rol = topo ? 0 : box.scrollTop;
	box.textContent = '';
	semOfertaEl.clear();
	if (!all.length) box.append(el('div', 'mw-empty', lista.length ? 'Nada encontrado com esses filtros.' : 'Nenhuma loja aberta agora.'));
	appendRows(box, 0, Math.min(limite, all.length));
	box.scrollTop = rol;
	requestAnimationFrame(maisLinhas);   // janela alta: o 1º lote pode não encher a lista (e aí não há rolagem para pedir mais)
}

/** Seta na coluna que está ordenando a lista de Comprar (▲ crescente, ▼ decrescente). */
function marcaOrdem() {
	const v = $('.mw-sort')?.value || 'preco';
	const CRESCE = new Set(['preco', 'nome', 'estoquea', 'vard']);
	root().querySelectorAll('.mw-head [data-ord]').forEach(c => {
		const on = c.dataset.ord.split(',').includes(v);
		c.classList.toggle('on', on);
		c.dataset.seta = on ? (CRESCE.has(v) ? '▲' : '▼') : '';
		c.title = 'Clique para ordenar por esta coluna; de novo, inverte';
	});
}

// #747: rolagem infinita: desenha mais um lote quando o fim da lista chega perto
function appendRows(box, de, ate) {
	const all = listaAtual;
	for (const x of all.slice(de, ate)) {
		const row = el('div', 'mw-row');
		const name = el('span', 'mw-name');
		name.append(favStar(x.id), document.createTextNode(baseName(x.id)));
		if (x.rmax > 0) name.append(el('small', '', x.rmin === x.rmax ? `+${x.rmax}` : `+${x.rmin}~+${x.rmax}`));
		name.append(el('em', '', `${x.offers} oferta${x.offers > 1 ? 's' : ''}`));
		if (x.none) name.querySelector('em').textContent = 'sem oferta · crie uma ordem';
		const price = el('span', 'mw-price', x.none ? precoSemOferta(x.min) : `${fmt(x.min)} z`);
		if (x.none) { price.classList.add('flat'); price.title = 'Preço de mercado (ninguém vendendo agora)'; semOfertaEl.set(x.id, price); }
		row.append(iconBox(x.id), name, price, varCell(x.var), el('span', '', x.none ? '—' : fmt(x.qty)));
		ItemTooltip.attach(row, x.id);
		row.addEventListener('contextmenu', e => itemInfo(x.id, e));
		row.addEventListener('click', () => openDetail(x.id));
		box.append(row);
	}
	const missing = all.slice(de, ate).filter(x => x.none && !priceCache.has(x.id)).map(x => x.id);
	if (missing.length) fetchPrices(missing);
	$('.mw-pageinfo').textContent = all.length ? `${fmt(Math.min(ate, all.length))} de ${fmt(all.length)} itens${ate < all.length ? ' · role para ver mais' : ''}` : '';
}
function maisLinhas() {
	const box = $('.mw-rows');
	if (!box || box.offsetParent === null || limite >= listaAtual.length) return;
	if (box.scrollTop + box.clientHeight < box.scrollHeight - 300) return;
	const de = limite;
	limite = Math.min(listaAtual.length, limite + PER_PAGE);
	appendRows(box, de, limite);
	requestAnimationFrame(maisLinhas);
}

async function openDetail(id, abaMk) {
	detail = id;
	detailRef = null; detailMk = null;   // nada do item anterior na linha da ordem
	offers = []; novas = [];             // #875: o Comprar agora não conta com as ofertas do item anterior
	$('.mw-listarea').hidden = true;
	$('.mw-detail').hidden = false;
	$('.mw-dicon').textContent = '';
	$('.mw-dicon').append(iconBox(id));
	$('.mw-dname').textContent = baseName(id);
	// #742: cabeçalho do detalhe (ícone e nome) com o tooltip do item aberto; liga uma vez só
	for (const s of ['.mw-dicon', '.mw-dname']) {
		const n = $(s);
		if (n && !n.dataset.tip) { n.dataset.tip = '1'; ItemTooltip.attach(n, () => detail); }
	}
	$('.mw-dsum').textContent = '';
	$('.mw-offers').textContent = '';
	$('.mw-do-hint').textContent = '';
	refOf(id).then(r => {
		if (!r || detail !== id) return;
		const fair = Math.floor(r.P * 0.8);
		$('.mw-do-price').value = String(r.P || fair || 1);
		detailRef = r;
		drawOrderHint();
	});
	await refreshOffers();
	// #722: embaixo das ofertas, o mercado do item (divisória arrastável, como as ordens em Vender)
	const det = await MercadoItem.painel($('.mw-detail'), id, {
		request, janela: $('#MercadoWindow'), altura: position.mk || 300, aba: abaMk,
		salvaAltura: h => { position.mk = h; position.save?.(); },
	});
	if (detail === id && det) { detailMk = det.m; drawOrderHint(); }
}

/** precoref <item>: preço de mercado, menor oferta, NPC paga, melhor ordem fake. */
async function refOf(id) {
	try {
		const p = (await request(`precoref ${id}`)).split('|');
		if (p[0] !== 'ok') return null;
		return { P: +p[1], min: +p[2], npc: +p[3], bid: +p[4], bidq: +p[5], dem: +p[6] };
	} catch (e) { return null; }
}

async function createOrder() {
	const q = Math.max(1, Math.floor(+$('.mw-do-qty').value || 1));
	const p = Math.max(1, Math.floor(+$('.mw-do-price').value || 0));
	if (!detail || !p) return;
	try {
		const r = (await request(`ordem ${detail} ${q} ${p}`)).split('|');
		message(r.slice(1).join('|'), r[0] === 'ok' ? 'ok' : 'error');
	} catch (e) { message(e.message, 'error'); }
	// #874: a ordem pode ter levado anúncios na hora. O clique foi no botão da linha de ordem, longe da lista: refaz inteira.
	await refreshOffers();
	refreshLista(true);
	refreshSaldo();
}

/**
 * #875: "Comprar agora" — as ofertas mais baratas até a quantidade, sem passar do preço; o que faltar não vira ordem.
 * O cálculo usa o que a janela sabe (linhas vivas + ofertas novas ainda não mostradas); o servidor confere tudo de novo.
 * -> { q, total, topo, linhas: Map(slot -> unidades levadas) }
 */
function varredura(q, max) {
	const todas = offers.filter(o => !o.gone && o.person !== 0).concat(novas.filter(o => o.person !== 0)).sort((a, b) => a.price - b.price);
	const out = { q: 0, total: 0, topo: 0, linhas: new Map() };
	for (const o of todas) {
		if (out.q >= q || o.price > max) break;
		const n = Math.min(q - out.q, o.qty);
		out.q += n; out.total += n * o.price; out.topo = o.price;
		out.linhas.set(o.slot, n);
	}
	return out;
}

async function comprarAgora() {
	const q = Math.max(1, Math.floor(+$('.mw-do-qty').value || 1));
	const p = Math.max(1, Math.floor(+$('.mw-do-price').value || 0));
	if (!detail || !p || busy) return;
	busy = true;
	message('Comprando em lote...');
	try {
		const r = (await request(`comprarlote ${detail} ${q} ${p}`, 30000)).split('|');
		if (r[0] === 'ok') {
			message(r.slice(4).join('|'), +r[1] < q ? 'warn' : 'ok');
			ChatBox.addText(`[Mercado] ${r.slice(4).join('|')}`, ChatBox.TYPE.BLUE, ChatBox.FILTER.PUBLIC_LOG);
		} else message(r.slice(1).join('|'), 'error');
	} catch (e) { message(e.message, 'error'); }
	busy = false;
	await refreshOffers();   // mesmo motivo do createOrder: o mouse está na linha de ordem
	refreshLista(true);
	refreshSaldo();
}

// Linha "Criar ordem de compra": atalhos em % do preço e o que pesa na chance (#722).
let detailRef = null, detailMk = null;
function drawOrderHint() {
	const hint = $('.mw-do-hint');
	if (!hint) return;
	const r = detailRef, m = detailMk;
	const p = Math.max(0, Math.floor(+$('.mw-do-price').value || 0)), q = Math.max(1, Math.floor(+$('.mw-do-qty').value || 1));
	drawVarredura(q, p);
	if (!r?.P) { hint.textContent = ''; return; }
	let pcts = $('.mw-do-pcts');
	if (!pcts) {
		pcts = el('span', 'mw-do-pcts');
		for (const f of [0.8, 1, 1.3, 1.6, 2]) {
			const b = el('button', 'mw-sub', `${Math.round(f * 100)}%`);
			b.title = `${Math.round(f * 100)}% do preço de mercado`;
			b.addEventListener('click', () => { $('.mw-do-price').value = String(Math.round((detailRef?.P || 0) * f)); drawOrderHint(); });
			pcts.append(b);
		}
		hint.before(pcts);
	}
	const bids = m?.b || [], asks = m?.a || [];
	const frente = bids.filter(b => b[0] > p).length;
	const partes = [`mercado ~${fmt(r.P)} z`];
	if (m) partes.push(`aparece ${MercadoItem.aparece(m.lam)}`);
	const v = varredura(q, p);
	if (v.q) partes.push(v.q >= q ? `os anúncios têm as ${fmt(q)}: ${fmt(v.total)} z (média ${fmt(Math.round(v.total / v.q))}, até ${fmt(v.topo)} z)`
		: `os anúncios têm ${fmt(v.q)} de ${fmt(q)} até esse preço: ${fmt(v.total)} z`);
	else if (m) partes.push(frente ? `${frente} ordem(ns) acima da sua` : 'a sua seria a maior ordem');
	partes.push(`ordem reserva ${fmt(p * q)} z (volta se cancelar)`);
	hint.textContent = partes.join(' · ');
}

/**
 * #875: pinta na lista as ofertas que o "Comprar agora" levaria (a última pode ser parcial: "8 de 26") e mostra no botão
 * quanto vem. Só muda classe e um rótulo dentro da linha: nada muda de tamanho nem de lugar.
 */
function drawVarredura(q, p) {
	const v = p ? varredura(q, p) : { q: 0, total: 0, linhas: new Map() };
	for (const o of offers) {
		if (!o._row) continue;
		const n = v.linhas.get(o.slot) || 0;
		o._row.classList.toggle('mw-ovai', n > 0);
		if (o._lote) o._lote.textContent = n > 0 && n < o.qty ? `${fmt(n)} de ${fmt(o.qty)}` : '';
	}
	const b = $('.mw-do-now');
	if (!b) return;
	b.disabled = !v.q;
	b._v = v;
	if (!b.classList.contains('confirm')) b.textContent = v.q ? `Comprar agora (${fmt(v.q)})` : 'Comprar agora';
	b.title = v.q ? `Compra ${fmt(v.q)} un. dos anúncios mais baratos por ${fmt(v.total)} z, sem passar de ${fmt(p)} z cada. O que faltar não vira ordem.`
		: 'Nenhum anúncio até esse preço agora.';
}

function closeDetail() {
	detail = 0;
	vivoPara();
	ItemTooltip.hide();
	$('.mw-detail').hidden = true;
	$('.mw-listarea').hidden = false;
}

// ---------------------------------------------------------------- #876: lista de ofertas viva
// A lista se atualiza sozinha (aviso do Mercado, a cada 15 s com o detalhe aberto, depois de comprar), mas nada muda de
// lugar embaixo do mouse: anúncio vendido fica na linha, cinza, com "vendido"; quantidade muda no lugar; preço que mudou
// conta como vendido e o anúncio volta como novo; anúncio novo não entra no meio, fica na faixa "N novas · Mostrar".
// A lista inteira só se refaz por ação do jogador fora dela (abrir o item, ⟳, Mostrar, Criar ordem, Comprar agora).
let novas = [];          // ofertas que existem mas ainda não estão na tela
let vivoTimer = 0;
const VIVO_MS = 15000;

function parseOfertas(text) {
	const p = String(text).split('|');
	if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida.');
	return (p[2] || '').split(';').filter(Boolean).map(r => {
		const c = r.split(':');
		return {
			person: +c[0], slot: c[1], qty: +c[2], price: +c[3],
			item: asClientItem(+p[1], +c[4], +c[5], [+c[6], +c[7], +c[8], +c[9]], c[10], +c[2]),
			closes: +c[11] || 0,
			seller: c.slice(12).join(':')
		};
	}).sort((a, b) => a.price - b.price);
}

/** Lista inteira de novo (o jogador pediu, ou o mouse não está nela). */
async function refreshOffers() {
	if (!detail) return;
	const id = detail;
	try {
		const fresh = parseOfertas(await request(`ofertas ${id}`));
		if (detail !== id) return;
		offers = fresh;
		novas = [];
		drawOffers();
	} catch (e) { message(e.message, 'error'); }
	vivoAgenda();
}

/** Atualização sem mexer na tela: junta o que chegou com as linhas que já estão desenhadas. */
async function refreshOffersVivo() {
	if (!detail || busy) return;
	const id = detail;
	let fresh;
	try { fresh = parseOfertas(await request(`ofertas ${id}`)); } catch (e) { return; }   // automático: sem aviso de erro
	if (detail !== id || busy) return;
	if (!offers.length) { offers = fresh; novas = []; drawOffers(); return; }   // lista vazia ("ninguém vendendo"): nada a empurrar
	const porSlot = new Map(fresh.map(f => [f.slot, f]));
	const naTela = new Set();
	for (const o of offers) {
		naTela.add(o.slot);
		if (o.gone) continue;
		const f = porSlot.get(o.slot);
		if (!f) marcaVendido(o, 'vendido');
		else if (f.price !== o.price) marcaVendido(o, 'preço mudou');
		else if (f.qty !== o.qty) mudaQtd(o, f.qty);
	}
	// novas: o que existe e não está vivo na tela (inclui o anúncio que mudou de preço, com o preço novo)
	novas = fresh.filter(f => !naTela.has(f.slot) || offers.some(o => o.slot === f.slot && o.gone && o.price !== f.price));
	drawResumo(fresh);
	drawNovas();
	drawOrderHint();
}

function vivoAgenda() {
	clearTimeout(vivoTimer);
	vivoTimer = setTimeout(async () => {
		vivoTimer = 0;
		if (!MercadoWindow.__active || !detail || tab !== 'comprar') return;   // janela fechada ou fora do detalhe: para
		if (!document.hidden) await refreshOffersVivo();
		vivoAgenda();
	}, VIVO_MS);
}
function vivoPara() { clearTimeout(vivoTimer); vivoTimer = 0; }

function drawResumo(list) {
	const vivas = list.filter(o => !o.gone);
	const total = vivas.reduce((s, o) => s + o.qty, 0);
	$('.mw-dsum').textContent = vivas.length ? `${vivas.length} oferta${vivas.length > 1 ? 's' : ''} · ${fmt(total)} un. · a partir de ${fmt(vivas[0].price)} z` : '';
}

function drawNovas() {
	const b = $('.mw-onew');
	if (!b) return;
	const n = novas.length, min = n ? Math.min(...novas.map(o => o.price)) : 0;
	b.hidden = !n;
	b.textContent = n ? `${n} ${n > 1 ? 'ofertas novas' : 'oferta nova'}, a partir de ${fmt(min)} z · Mostrar` : '';
	b.title = 'Refaz a lista em ordem de preço, já sem os vendidos.';
}

/** Some os botões e fica "vendido" (ou "preço mudou"); a linha guarda a altura que tinha. */
function marcaVendido(o, motivo) {
	o.gone = motivo;
	const row = o._row;
	if (!row) return;
	row.style.height = `${row.offsetHeight}px`;
	row.classList.add('mw-gone');
	row.classList.remove('mw-ovai');
	for (const b of o._btns || []) b._disarm?.();
	o._buyBox.textContent = '';
	o._buyBox.append(el('span', 'mw-tag sold', motivo));
}

/** Venda parcial: o número muda no lugar e pisca; botão armado desarma e a linha fica travada por um instante. */
function mudaQtd(o, q) {
	o.qty = q;
	o.item.count = q;
	o._lock = Date.now() + 600;
	if (!o._row) return;
	o._qtyEl.textContent = fmt(q);
	o._row.classList.remove('mw-pisca');
	void o._row.offsetWidth;   // reinicia a animação
	o._row.classList.add('mw-pisca');
	for (const b of o._btns || []) b._disarm?.();
	if (o._qtyIn) {
		o._qtyIn.max = String(q);
		if (+o._qtyIn.value > q) o._qtyIn.value = String(q);
	}
	if (o._all) {
		o._all._label = `Tudo (${fmt(q)})`;
		o._all.textContent = o._all._label;
		o._all.title = `Comprar as ${fmt(q)} unidades por ${fmt(q * o.price)} z`;
	}
}

function drawOffers() {
	const box = $('.mw-offers');
	box.textContent = '';
	drawResumo(offers);
	drawNovas();
	if (!offers.length) { box.append(el('div', 'mw-empty', 'Ninguém vendendo agora. Crie uma ordem de compra acima: os vendedores do mercado enchem com o tempo.')); drawOrderHint(); return; }
	for (const o of offers) {
		const row = el('div', 'mw-orow');
		o._row = row;
		o._btns = [];
		const qty = el('input');
		qty.type = 'number';
		qty.min = '1';
		qty.max = String(o.qty);
		qty.value = '1';
		// confirmação no próprio botão (2 cliques), sem diálogo
		const armedBtn = (label, getQty) => {
			const b = el('button', 'mw-btn buy', label);
			b._label = label;
			let armed = 0;
			b._disarm = () => { if (armed) clearTimeout(armed); armed = 0; b.classList.remove('confirm'); b.textContent = b._label; };
			b.addEventListener('click', () => {
				if (o.gone || Date.now() < (o._lock || 0)) return;   // #876: a linha acabou de mudar; o clique pode ser do que estava antes
				const q = getQty();
				if (!armed) {
					armed = setTimeout(() => b._disarm(), 3500);
					b.classList.add('confirm');
					b.textContent = `${fmt(q * o.price)} z?`;
					return;
				}
				b._disarm();
				buy(o, q);
			});
			o._btns.push(b);
			return b;
		};
		const btn = armedBtn('Comprar', () => Math.max(1, Math.min(o.qty, Math.floor(+qty.value || 1))));
		const btnAll = armedBtn(`Tudo (${fmt(o.qty)})`, () => o.qty);
		btnAll.title = `Comprar as ${fmt(o.qty)} unidades por ${fmt(o.qty * o.price)} z`;
		const buyBox = el('span', 'mw-buy');
		o._buyBox = buyBox;
		if (o.person === 0) {
			// seu próprio anúncio: só aparece (não dá para comprar de si mesmo)
			buyBox.append(el('span', 'mw-tag mine', 'seu anúncio'));
		} else {
			if (o.qty > 1) { buyBox.append(qty); o._qtyIn = qty; }
			buyBox.append(btn);
			if (o.qty > 1) { buyBox.append(btnAll); o._all = btnAll; }
		}
		const seller = el('span', 'mw-seller', o.seller);
		if (o.closes) seller.append(el('small', '', `fecha em ${dur(o.closes)}`));
		o._qtyEl = el('span', '', fmt(o.qty));
		const qcell = el('span', 'mw-oqty');
		o._lote = el('small', 'mw-olote');   // #875: "8 de 26" quando o Comprar agora leva parte
		qcell.append(o._qtyEl, o._lote);
		row.append(iconBox(o.item.ITID), el('span', 'mw-name', itemName(o.item)), seller, qcell, el('span', 'mw-price', `${fmt(o.price)} z`), buyBox);
		// #742: ícone e nome inteiro (a coluna toda, não só as letras)
		ItemTooltip.attach(row.children[0], () => o.item);
		ItemTooltip.attach(row.children[1], () => o.item);
		row.addEventListener('contextmenu', e => itemInfo(o.item, e));
		box.append(row);
	}
	drawOrderHint();
}

async function buy(o, q) {
	if (busy) return;
	busy = true;
	message('Comprando...');
	try {
		// #877: vai junto o preço que a linha mostra; o servidor recusa se o anúncio estiver mais caro
		const p = (await request(`comprarm ${o.person} ${o.slot} ${q} ${o.price}`)).split('|');
		message(p.slice(1).join('|'), p[0] === 'ok' ? 'ok' : 'error');
		if (p[0] === 'ok') ChatBox.addText(`[Mercado] ${p.slice(1).join('|')}`, ChatBox.TYPE.BLUE, ChatBox.FILTER.PUBLIC_LOG);
	} catch (e) { message(e.message, 'error'); }
	busy = false;
	// #876: o mouse está nesta linha; atualiza sem mexer (vendido/quantidade no lugar), nunca a lista inteira
	await refreshOffersVivo();
	refreshLista(true);
	refreshSaldo();
}

// ---------------------------------------------------------------------------
// Armazém
// ---------------------------------------------------------------------------
async function refreshWh(quiet) {
	try {
		const p = (await request('armazem')).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida.');
		setSide(+p[3], +p[1], +p[2]);
		wh = (p[4] || '').split(';').filter(Boolean).map(r => {
			const c = r.split(':');
			// chave:item:qtd:refino:atributo:c1:c2:c3:c4:opções:tipo:favorito
			return { key: c[0], fav: c[11] === '1', item: asClientItem(+c[1], +c[3], +c[4], [+c[5], +c[6], +c[7], +c[8]], c[9], +c[2], c[10] === undefined ? NaN : +c[10]) };
		});
		if (!quiet) message(`${fmt(wh.length)} de ${fmt(whMax)} slots usados no Armazém do Mercado.`);
		drawWh();
	} catch (e) { message(e.message, 'error'); }
}

// #164: a grade do Armazém é uma "Grade de itens" padrão (ItemGrid): Ordenar
// (inclui preço do Mercado), Agrupar lembrado por aba, Filtros avançados.
ItemGrid.register('wh', {
	label: 'Armazém do Mercado',
	theme: 'dark',
	host: () => root()?.querySelector('.mw-page[data-page="armazem"]'),
	refresh: () => drawWh(),
	groupKey: () => `wh:${catTab.wh}`,
	items: () => wh.map(w => w.item),
});
function whCell(w) {
	const cell = el('div', 'mw-cell');
	cell.draggable = true;
	ItemSlot.fill(cell, w.item, { count: w.item.count, tooltip: false, info: false });
	if (w.fav) { const st = el('u', 'mw-favmark', '★'); st.title = 'Favorito (volta favorito para a mochila)'; cell.append(st); }
	ItemTooltip.attach(cell, () => w.item, { note: () => [w.item.count > 1 ? `${fmt(w.item.count)} un.` : '', w.fav ? '★ Favorito' : ''].filter(Boolean).join(' · ') });
	cell.addEventListener('dragstart', event => {
		ItemTooltip.hide();
		event.dataTransfer.setData('Text', JSON.stringify((window._OBJ_DRAG_ = {
			type: 'item', from: 'MercadoArmazem',
			data: Object.assign({}, w.item, { index: w.key })
		})));
	});
	cell.addEventListener('dragend', () => { delete window._OBJ_DRAG_; });
	cell.addEventListener('dblclick', () => askCount(w.item.count, n => take(w.key, n, w)));
	cell.addEventListener('contextmenu', e => itemInfo(w.item, e));
	// Ctrl+clique: saca a pilha inteira, sem perguntar (como o quick-move na Kafra)
	cell.addEventListener('click', e => {
		if (!e.ctrlKey || e.button !== 0) return;
		e.preventDefault();
		e.stopImmediatePropagation();
		take(w.key, w.item.count || 1, w);
	});
	return cell;
}

function drawWh() {
	const grid = $('.mw-whgrid');
	if (!grid) return;
	const q = ($('.mw-whsearch')?.value || '').trim().toLowerCase();
	drawCatTabs('wh', wh, drawWh);
	const list = wh.filter(w => inTab('wh', w) && matches(itemName(w.item), terms(q)));
	ItemGrid.render('wh', grid, list, {
		itemOf: w => w.item,
		keyOf: w => w.key,
		cell: whCell,
		empty: ({ total }) => !wh.length ? 'Vazio. Compre pela aba Comprar ou arraste itens da mochila para cá.'
			: !total ? 'Nada com esse nome.' : 'Nenhum item passa nos filtros avançados.',
	});
}

// Abas de categoria do Armazém e do seletor do Vender (como as do inventário).
// Tipos do item (rAthena): 0 cura, 2 usável, 11 uso c/ atraso, 18 cash -> Itens;
// #750: as abas da Mochila/Kafra (ItemCategory), na mesma ordem, mais Favoritos no fim
const CAT_TABS = [['all', 'Todos'], ...ItemCategory.CATEGORIES.map(c => [c.id, c.label]), ['fav', 'Favoritos']];
const catTab = { wh: 'all', sell: 'all' };
let costumeRefs = { lista: null, catalog: null, ids: new Set() };
function costumeFromCatalog(id) {
	if (costumeRefs.lista !== lista || costumeRefs.catalog !== catalog) {
		const ids = new Set();
		for (const item of lista) if (item.cat === 4) ids.add(item.id);
		for (const item of catalog || []) if (item.cat === 4) ids.add(item.id);
		costumeRefs = { lista, catalog, ids };
	}
	return costumeRefs.ids.has(id);
}
function itemTab(item) {
	if (costumeFromCatalog(item?.ITID)) return 'costume';
	return ItemCategory.categoryOf(item);
}
// como na Mochila/Kafra: favorito só aparece em Todos e em Favoritos
function inTab(which, e) {
	const t = catTab[which];
	if (t === 'all') return true;
	if (t === 'fav') return !!e.fav;
	return !e.fav && itemTab(e.item) === t;
}
function drawCatTabs(which, entries, redraw) {
	const box = root()?.querySelector(`.mw-ctabs[data-for="${which}"]`);
	if (!box) return;
	box.classList.add('ui-tabs');
	box.textContent = '';
	const conta = new Map();
	for (const e of entries) { const k = e.fav ? 'fav' : itemTab(e.item); conta.set(k, (conta.get(k) || 0) + 1); }
	for (const [key, label] of CAT_TABS) {
		const n = key === 'all' ? entries.length : (conta.get(key) || 0);
		const b = el('button', catTab[which] === key ? 'on' : '');
		b.type = 'button';
		b.append(document.createTextNode(label), el('span', 'c', fmt(n)));
		b.addEventListener('click', () => { catTab[which] = key; redraw(); });
		box.append(b);
	}
}

/** Pergunta a quantidade (InputBox nativo) quando houver mais de uma. */
function askCount(max, done) {
	if (max <= 1) { done(1); return; }
	InputBox.append();
	InputBox.setType('number', false, max);
	InputBox.onSubmitRequest = value => {
		InputBox.remove();
		const n = Math.max(1, Math.min(max, parseInt(value, 10) || 0));
		if (n) done(n);
	};
}

/** Mesmo item (id, refino, cartas) — para achar na mochila o que acabou de sair do Armazém. */
function sameItem(a, b) {
	const s = x => x.slot || {};
	return a.ITID === b.ITID && (a.RefiningLevel || 0) === (b.RefiningLevel || 0) &&
		['card1', 'card2', 'card3', 'card4'].every(k => (s(a)[k] || 0) === (s(b)[k] || 0));
}
function invList() {
	try { return UIManager.getComponent('Inventory')?.list || []; } catch (e) { return []; }
}

/**
 * Item favorito sacado do Armazém volta favorito: o servidor não tem comando
 * de script para isso, então o client manda o mesmo pacote da aba Fav
 * (0x907, favorite 0 = favoritar) quando o item chega na mochila. Só se a
 * mochila ainda não tinha esse item (senão ele empilhou numa pilha existente).
 */
function refavorite(w) {
	const before = new Set(invList().filter(it => sameItem(it, w.item)).map(it => it.index));
	if (before.size) return;
	let tries = 0;
	const tick = () => {
		const hit = invList().find(it => sameItem(it, w.item) && !before.has(it.index));
		if (hit) {
			if (!(hit.PlaceETCTab > 0)) {
				const pkt = new PACKET.CZ.INVENTORY_TAB();
				pkt.item_index = hit.index;
				pkt.favorite = 0;
				Network.sendPacket(pkt);
			}
			return;
		}
		if (++tries < 20) setTimeout(tick, 100);
	};
	return tick;
}

async function take(key, n, w) {
	if (busy) return;
	busy = true;
	try {
		const fav = w?.fav ? refavorite(w) : null;
		const p = (await request(`sacar ${key} ${n}`)).split('|');
		message(p.slice(1).join('|'), p[0] === 'ok' ? 'ok' : 'error');
		if (p[0] === 'ok' && fav) setTimeout(fav, 50);
	} catch (e) { message(e.message, 'error'); }
	busy = false;
	refreshWh(true);
}

async function deposit(index, n) {
	if (busy) return;
	busy = true;
	try {
		const p = (await request(`depositar ${index} ${n}`)).split('|');
		message(p.slice(1).join('|'), p[0] === 'ok' ? 'ok' : 'error');
	} catch (e) { message(e.message, 'error'); }
	busy = false;
	refreshWh(true);
}

/** Item da mochila solto na grade do Armazém. */
function onGridDrop(event) {
	event.preventDefault();
	event.stopImmediatePropagation();
	$('.mw-whgrid')?.classList.remove('dropping');
	let data;
	try { data = JSON.parse(event.dataTransfer.getData('Text')); } catch (e) { return; }
	if (data?.type !== 'item' || data.from !== 'Inventory' || !data.data) return;
	const it = data.data;
	askCount(it.count || 1, n => deposit(it.index, n));
}

// ---------------------------------------------------------------------------
// Vender: anúncios (da mochila ou do Armazém) e ordens de compra fake
// ---------------------------------------------------------------------------
let sellSrc = 'm';
let sellItems = [];        // [{ key: 'm<índice>' | 'w<chave>', item }]
let sellSel = null;
let sellSelSig = '';
let sellRef = null;
let ordens = [];           // [{ person, slot, id, qty, price, seller }]
let meus = { saldo: 0, zeny: 0, an: [], or: [], hi: [] };
let sub = 'anuncios';
let novoDesde = 0;   // #777: Histórico aberto pelo aviso de venda: o que chegou depois disto (unix) fica em verde até fechar a janela

/**
 * Trava de venda dos favoritos (botão da aba Fav do inventário): 1 = ligada.
 * Com ela, itens da aba Fav não aparecem para vender e o servidor os recusa.
 */
function saleLock() {
	try { return UIManager.getComponent('Inventory')?.npcsalelock ? 1 : 0; } catch (e) { return 0; }
}

/**
 * Botão que pede confirmação com um 2º clique (sem diálogo).
 * `label` pode ser uma função (texto que muda); `need()` falso = 1 clique basta (#530).
 */
function confirmButton(label, ask2, run, cls = 'mw-btn buy', need = () => true) {
	const text = () => typeof label === 'function' ? label() : label;
	const btn = el('button', cls, text());
	let armed = 0;
	btn.addEventListener('click', () => {
		if (!armed && !need()) { run(); return; }
		if (!armed) {
			armed = setTimeout(() => { armed = 0; btn.classList.remove('confirm'); btn.textContent = text(); }, 3500);
			btn.classList.add('confirm');
			btn.textContent = ask2();
			return;
		}
		clearTimeout(armed);
		armed = 0;
		btn.classList.remove('confirm');
		btn.textContent = text();
		run();
	});
	return btn;
}

/**
 * A mochila do Vender vem direto do inventário do client (sem pedir ao
 * servidor): itens identificados, sem aluguel; os da aba Fav somem com a trava
 * de venda ligada; os travados (Alt+clique na mochila, ItemMarks) nunca
 * aparecem. Equipados já não estão na lista do inventário. O servidor
 * confere tudo de novo ao anunciar. O índice é o do client (= servidor + 2).
 */
function sellFromInventory() {
	let list = [];
	try { list = UIManager.getComponent('Inventory')?.list || []; } catch (e) { list = []; }
	const locked = saleLock();
	return list
		.filter(it => it && it.ITID && it.IsIdentified && !it.HireExpireDate && !(locked && it.PlaceETCTab > 0) && !ItemMarks.isLocked(it))
		.map(it => ({ key: `m${it.index}`, fav: it.PlaceETCTab > 0, item: it }));
}

// Non-stackable items occupy one slot; their inventory packets may omit count.
function sellCount(item) {
	return Number.isInteger(item?.count) && item.count > 0 ? item.count : 1;
}

function sellStackable(item) {
	const type = Number.isFinite(item?.type) ? item.type : DB.getItemInfo(item?.ITID)?.type;
	return item?.count != null && ![4, 5, 7, 8, 12].includes(type);
}

function sellQuantity() {
	if (!sellSel || !sellStackable(sellSel.item)) return 1;
	return Math.max(1, Math.min(sellCount(sellSel.item), Math.floor(+$('.mw-sf-qty').value || 1)));
}

/**
 * Quando o inventário muda (pegou, jogou fora, equipou, vendeu, guardou na
 * Kafra...), redesenha a mochila do Vender — no máximo 1× a cada 150 ms e só
 * com a aba Vender aberta na fonte Mochila. Embrulha os 4 pontos por onde toda
 * mudança do inventário passa; nada é pedido ao servidor.
 */
let invHooked = false;
let invTimer = 0;
function onInventoryChanged() {
	clearTimeout(invTimer);
	invTimer = setTimeout(() => {
		if (!MercadoWindow.__active || tab !== 'vender' || sellSrc !== 'm') return;
		sellItems = sellFromInventory();
		if (sellSel && !sellItems.some(x => x.key === sellSel.key && ItemMarks.signature(x.item) === sellSelSig)) selectSell(null);
		else if (sellSel) {
			// a quantidade do item escolhido pode ter mudado
			const cur = sellItems.find(x => x.key === sellSel.key);
			if (cur) {
				sellSel = cur;
				$('.mw-sf-qty-row').hidden = !sellStackable(cur.item);
				$('.mw-sf-qty').max = String(sellCount(cur.item));
				updateTotal();
			}
		}
		prunePicks();
		drawSellGrid();
		ordInvMudou();   // "Você tem" e "Vender N" das ordens: só os itens que mudaram (#757)
	}, 150);
}
function hookInventory() {
	if (invHooked) return;
	let inv;
	try { inv = UIManager.getComponent('Inventory'); } catch (e) { inv = null; }
	if (!inv) return;
	for (const fn of ['addItem', 'removeItem', 'updateItem', 'setItems']) {
		const orig = inv[fn];
		if (typeof orig !== 'function') continue;
		inv[fn] = function (...args) {
			const r = orig.apply(this, args);
			onInventoryChanged();
			return r;
		};
	}
	invHooked = true;
}

async function refreshSell() {
	try {
		if (sellSrc === 'm') {
			sellItems = sellFromInventory();
		} else if (sellSrc[0] === 'k') {
			sellItems = await kafraItens(+sellSrc.slice(1));
		} else {
			await refreshWh(true);
			const locked = saleLock();   // favoritos do Armazém seguem a trava de venda
			// travados (mesma assinatura do item) também não são anunciados do Armazém
			sellItems = wh.filter(w => !(locked && w.fav) && !ItemMarks.isLocked(w.item)).map(w => ({ key: `w${w.key}`, fav: w.fav, item: w.item }));
		}
		if (sellSel && !sellItems.some(s => s.key === sellSel.key && ItemMarks.signature(s.item) === sellSelSig)) selectSell(null);
		prunePicks();
		drawSellGrid();
	} catch (e) { message(e.message, 'error'); }
}

// A grade do Vender também é a "Grade de itens" padrão (ItemGrid, contexto 'sell'):
// Agrupar lembrado por origem (Mochila/Armazém) + aba.
ItemGrid.register('sell', {
	label: 'Vender',
	theme: 'dark',
	host: () => root()?.querySelector('.mw-sellsrc'),
	refresh: () => drawSellGrid(),
	groupKey: () => `sell:${sellSrc}:${catTab.sell}`,
	items: () => sellItems.map(x => x.item),
});
function drawSellGrid() {
	const grid = $('.mw-sellgrid');
	if (!grid) return;
	const q = ($('.mw-sellsearch')?.value || '').trim().toLowerCase();
	drawCatTabs('sell', sellItems, drawSellGrid);
	const list = sellItems.filter(s => inTab('sell', s) && matches(itemName(s.item), terms(q)));
	ItemGrid.render('sell', grid, list, {
		itemOf: s => s.item,
		keyOf: s => s.key,
		cell: s => {
			const cell = el('div', `mw-cell${sellSel?.key === s.key ? ' sel' : ''}${picks.has(s.key) ? ' pick' : ''}`);
			cell.dataset.key = s.key;
			ItemSlot.fill(cell, s.item, { count: sellCount(s.item), tooltip: false, info: false });
			ItemTooltip.attach(cell, () => s.item);
			cell.addEventListener('contextmenu', e => itemInfo(s.item, e));
			cell.addEventListener('click', e => onSellClick(s, e));
			return cell;
		},
		empty: ({ total }) => !sellItems.length ? 'Nada que possa ser anunciado aqui.'
			: !total ? 'Nada com esse nome.' : 'Nenhum item passa nos filtros avançados.',
	});
	// ordem da tela (depois de ordenar/agrupar; seção recolhida fica de fora): Shift e "Marcar visíveis"
	pickView = [...grid.querySelectorAll('.mw-cell[data-key]')].map(c => c.dataset.key);
}

async function selectSell(s) {
	sellSel = s;
	sellSelSig = s ? ItemMarks.signature(s.item) : '';
	if (s && sellMkId && sellMkId !== s.item.ITID) abreSellMk(s.item.ITID);   // #744: o mercado aberto acompanha o item escolhido
	drawSellPanel();
	root().querySelectorAll('.mw-sellgrid .mw-cell').forEach(c => c.classList.remove('sel'));
	if ($('.mw-sf-same')) $('.mw-sf-same').textContent = '';
	if (!s) return;
	drawSellGrid();
	$('.mw-sf-icon').textContent = '';
	$('.mw-sf-icon').append(iconBox(s.item.ITID));
	$('.mw-sf-name').textContent = itemName(s.item);
	$('.mw-sf-qty-row').hidden = !sellStackable(s.item);
	$('.mw-sf-qty').max = String(sellCount(s.item));
	$('.mw-sf-qty').value = String(sellStackable(s.item) ? sellCount(s.item) : 1);
	$('.mw-sf-info').textContent = 'Consultando o mercado...';
	$('.mw-sf-order').textContent = '';
	sellRef = await refOf(s.item.ITID);
	if (sellSel !== s) return;
	const info = $('.mw-sf-info');
	info.textContent = '';
	if (!sellRef || !sellRef.P) {
		info.append(el('span', '', 'O mercado ainda não negocia este item.'));
		$('.mw-sf-go').disabled = true;
		return;
	}
	$('.mw-sf-go').disabled = false;
	const line = (k, v) => info.append(el('span', '', k), el('b', '', v));
	line('Preço de mercado', `${fmt(sellRef.P)} z`);
	line('Menor oferta à venda', sellRef.min ? `${fmt(sellRef.min)} z` : 'ninguém vendendo');
	line('NPC paga', `${fmt(sellRef.npc)} z`);
	line('Compradores por dia', `~${fmt(sellRef.dem)}`);
	const refined = s.item.RefiningLevel || s.item.slot?.card1;
	$('.mw-sf-price').value = String(suggestPrice(s.item, sellRef));
	updateTotal();
	drawSame(s);
	// #722: vendidos na semana, gráfico pequeno, lugar na fila e o mercado completo do item
	sellMk = null;
	MercadoItem.resumoVenda($('.mw-sf'), s.item.ITID, {
		request, abrir: () => abreSellMk(s.item.ITID),
	}).then(r => { if (sellSel === s) { sellMk = r; updateTotal(); } });
	// ordem de compra fake para este item: vende na hora
	const best = ordens.filter(o => o.id === s.item.ITID).sort((a, b) => b.price - a.price)[0];
	const box = $('.mw-sf-order');
	if (best && !refined) {
		box.append(el('div', '', `${best.seller} compra por ${fmt(best.price)} z cada (até ${fmt(best.qty)}).`));
		if (s.key[0] === 'm') {
			const q = Math.min(best.qty, sellCount(s.item));
			box.append(confirmButton(`Vender ${fmt(q)} agora`, () => `+${fmt(q * best.price)} z?`, () => sellToOrder(best, q), 'mw-btn'));
		} else box.append(el('div', 'flat', s.key[0] === 'k' ? 'Tire da Kafra para a mochila para vender na hora.' : 'Saque do Armazém para vender na hora.'));
	}
}

function updateTotal() {
	const q = sellQuantity();
	const p = Math.max(0, Math.floor(+$('.mw-sf-price').value || 0));
	// total do anúncio: o Mercado não cobra taxa (MERCADO-PROJECT §4.6), então você recebe o total inteiro
	const box = $('.mw-sf-total:not(.mw-lote-total)');   // o quadro do lote também tem a classe mw-sf-total
	box.innerHTML = '';
	const linha = (rot, v, cls = '') => { box.append(el('span', '', rot)); box.append(el('b', cls, v)); };
	if (q > 1) linha(`${fmt(q)} × ${fmt(p)} z`, `${fmt(q * p)} z`);
	linha('Taxa do Mercado', '0 z (sem taxa)');
	linha('Você recebe', `${fmt(q * p)} z`, 'rec');
	if (sellRef?.P && p > sellRef.P * 1.3) box.append(el('span', 'aviso', `Bem acima do mercado (${fmt(sellRef.P)} z): vai demorar.`));
	else if (lowPrice()) box.append(el('span', 'aviso', `Bem abaixo do mercado (${fmt(sellRef.P)} z).`));
	sellMk?.fila?.(p);
}
let sellMk = null;

/** Preço abaixo de 70% do mercado: o Anunciar pede o 2º clique (#530). */
function lowPrice() {
	const p = Math.max(0, Math.floor(+$('.mw-sf-price')?.value || 0));
	return !!(sellRef?.P && p < sellRef.P * 0.7);
}

/** Sugestão: um pouco abaixo da menor oferta (ou o preço de mercado); refinado/carta nunca abaixo do mercado. */
function suggestPrice(item, ref) {
	const refined = item.RefiningLevel || item.slot?.card1;
	const base = refined ? Math.max(ref.P, ref.min) : (ref.min ? Math.min(ref.min - 1, Math.round(ref.P * 1.1)) : ref.P);
	return Math.max(1, base);
}

// ---------------------------------------------------------------------------
// Vender em lote (#527-#529): marcar vários itens e anunciar de uma vez.
// Cada item vira um pedido "anunciar" normal na fila (curto, longe dos 254
// bytes); o servidor confere tudo de novo, como no anúncio de um item só.
// ---------------------------------------------------------------------------
let pickMode = false;
const picks = new Map();      // chave da grade -> assinatura do item quando foi marcado
let pickLast = null;          // última chave clicada (Shift marca o intervalo)
let pickView = [];            // chaves na ordem da tela
const lotePrice = new Map();  // assinatura -> preço unitário do lote
const loteRefs = new Map();   // ITID -> { ref, at }
let loteGroupsNow = [];
let loteDraw = 0;
let loteWasOn = false;
let loteRun = null;           // { stop } enquanto anuncia
let loteSum = { n: 0, total: 0 };
let maxAn = 0;                // anuncios_max do servidor (0 = resposta antiga, não sabe)

const sigOf = item => ItemMarks.signature(item);
const listQty = item => sellStackable(item) ? sellCount(item) : 1;

function setPick(s, on) {
	if (on) picks.set(s.key, sigOf(s.item));
	else picks.delete(s.key);
}
function clearPicks() { picks.clear(); pickLast = null; lotePrice.clear(); }

/** Marcados que ainda existem e são o mesmo item; o resto sai da marcação. */
function pickedItems() {
	const out = [];
	for (const [key, sig] of picks) {
		const s = sellItems.find(x => x.key === key);
		if (!s || sigOf(s.item) !== sig) picks.delete(key);
		else out.push(s);
	}
	return out;
}
function prunePicks() {
	if (!picks.size || loteRun) return;
	const before = picks.size;
	pickedItems();
	if (picks.size !== before) afterPickChange();
}

function setPickMode(on) {
	pickMode = on;
	$('.mw-pick-toggle')?.classList.toggle('on', on);
	if (on && sellSel) { setPick(sellSel, true); sellSel = null; sellSelSig = ''; }
	if (!on) clearPicks();
	afterPickChange();
}

function onSellClick(s, e) {
	if (loteRun) return;
	if (sellSrc[0] !== 'k' && (pickMode || e.ctrlKey || e.metaKey || (e.shiftKey && picks.size))) {   // #751: da Kafra não marca lote
		// Ctrl+clique com um item já escolhido: os dois entram no lote
		if (!pickMode && !picks.size && sellSel && sellSel.key !== s.key) setPick(sellSel, true);
		const a = e.shiftKey && pickLast ? pickView.indexOf(pickLast) : -1, b = pickView.indexOf(s.key);
		if (a >= 0 && b >= 0) {
			for (const k of pickView.slice(Math.min(a, b), Math.max(a, b) + 1)) {
				const x = sellItems.find(y => y.key === k);
				if (x) setPick(x, true);
			}
		} else setPick(s, !picks.has(s.key));
		pickLast = s.key;
		afterPickChange();
		return;
	}
	if (picks.size) clearPicks();
	pickLast = s.key;
	selectSell(s);
}

/** Redesenha grade e painel depois de marcar/desmarcar. */
function afterPickChange() {
	if (!pickMode && picks.size === 1) {
		// fora do modo Selecionar, sobrou um: volta a ser o anúncio de um item só
		const only = pickedItems()[0];
		clearPicks();
		if (only) { selectSell(only); return; }
	}
	if (picks.size && sellSel) { sellSel = null; sellSelSig = ''; }
	drawSellGrid();
	drawSellPanel();
}

const loteOn = () => picks.size >= 2 || (pickMode && picks.size >= 1);

/** Painel da direita: lote, item único ou o texto vazio. */
function drawSellPanel() {
	if (!$('.mw-lote')) return;
	const on = loteOn();
	$('.mw-lote').hidden = !on;
	$('.mw-sf').hidden = on || !sellSel;
	$('.mw-sf-empty').hidden = on || !!sellSel;
	const n = picks.size;
	$('.mw-pick-count').textContent = n ? `${fmt(n)} marcado${n > 1 ? 's' : ''}` : 'Nada marcado';
	$('.mw-pickbar').hidden = !(pickMode || n);
	if (on) {
		if (!loteWasOn) refreshSaldo();   // vagas: quantos anúncios já existem
		if (!loteRun) drawLote();
	} else loteDraw++;   // cancela o preenchimento pendente
	loteWasOn = on;
}

async function loteRef(id) {
	const c = loteRefs.get(id);
	if (c && Date.now() - c.at < 60000) return c.ref;
	const ref = await refOf(id);
	loteRefs.set(id, { ref, at: Date.now() });
	return ref;
}

function rulePrice(item, ref) {
	if (!ref?.P) return 0;
	const mode = $('.mw-lote-mode').value;
	if (mode === 'P') return ref.P;
	if (mode === 'min') return Math.max(1, ref.min ? ref.min - 1 : ref.P);
	if (mode === 'pct') return Math.max(1, Math.round(ref.P * Math.max(1, Math.floor(+$('.mw-lote-pct').value || 100)) / 100));
	return suggestPrice(item, ref);
}

/** Itens marcados agrupados por item idêntico (as 10 espadas iguais viram uma linha). */
function loteGroups() {
	const groups = new Map();
	for (const s of pickedItems()) {
		const sig = sigOf(s.item);
		let g = groups.get(sig);
		if (!g) groups.set(sig, g = { sig, item: s.item, id: s.item.ITID, entries: [], units: 0, ref: undefined });
		g.entries.push(s);
		g.units += listQty(s.item);
	}
	return [...groups.values()];
}

async function drawLote() {
	const t = ++loteDraw;
	const list = $('.mw-lote-list');
	list.textContent = '';
	loteGroupsNow = loteGroups().map(g => {
		const row = el('div', 'mw-lote-row');
		const icon = iconBox(g.id);
		ItemTooltip.attach(icon, () => g.item);
		const name = el('div', 'mw-lote-name', itemName(g.item));
		name.title = itemName(g.item);
		name.append(el('small', '', `×${fmt(g.units)}${g.entries.length > 1 ? ` em ${fmt(g.entries.length)} anúncios` : ''}`));
		const inp = el('input');
		inp.type = 'number';
		inp.min = '1';
		inp.placeholder = '...';
		inp.title = 'Preço por unidade';
		if (lotePrice.has(g.sig)) inp.value = String(lotePrice.get(g.sig));
		inp.addEventListener('input', () => { lotePrice.set(g.sig, Math.max(0, Math.floor(+inp.value || 0))); loteTotals(); });
		inp.addEventListener('keydown', e => e.stopPropagation());
		const x = el('button', 'mw-lote-x', '×');
		x.title = 'Tirar do lote';
		x.addEventListener('click', () => { if (loteRun) return; for (const s of g.entries) picks.delete(s.key); afterPickChange(); });
		row.append(icon, name, inp, x);
		list.append(row);
		return Object.assign(g, { row, input: inp });
	});
	loteTotals();
	for (const g of loteGroupsNow) {
		const ref = await loteRef(g.id);
		if (t !== loteDraw) return;
		g.ref = ref;
		if (!ref?.P) {
			g.row.classList.add('off');
			g.input.disabled = true;
			g.input.value = '';
			g.input.placeholder = 'sem mercado';
			g.row.title = 'O mercado ainda não negocia este item: fica fora do lote.';
		} else if (!lotePrice.has(g.sig)) {
			lotePrice.set(g.sig, rulePrice(g.item, ref));
			g.input.value = String(lotePrice.get(g.sig));
		}
		loteTotals();
	}
}

/** "Preço de todos" mudou: reescreve o preço de todas as linhas. */
function applyRule() {
	$('.mw-lote-pct').hidden = $('.mw-lote-mode').value !== 'pct';
	for (const g of loteGroupsNow) {
		if (!g.ref?.P) continue;
		lotePrice.set(g.sig, rulePrice(g.item, g.ref));
		g.input.value = String(lotePrice.get(g.sig));
	}
	loteTotals();
}

function loteTotals() {
	let total = 0, n = 0, pending = 0, noMarket = 0, noPrice = 0;
	for (const g of loteGroupsNow) {
		if (g.ref === undefined) { pending++; continue; }
		if (!g.ref?.P) { noMarket += g.entries.length; continue; }
		const p = lotePrice.get(g.sig) || 0;
		if (p < 1) { noPrice += g.entries.length; continue; }
		total += p * g.units;
		n += g.entries.length;
	}
	loteSum = { n, total };
	const used = meus.an.length, free = maxAn ? Math.max(0, maxAn - used) : Infinity;
	$('.mw-lote-title').textContent = 'Anunciar em lote';
	$('.mw-lote-slots').textContent = maxAn ? `vagas: ${fmt(free)} de ${fmt(maxAn)}` : `${fmt(used)} anúncios seus`;
	$('.mw-lote-total').textContent = pending ? 'Consultando o mercado...' : `Total: ${fmt(total)} z`;
	const warn = [];
	if (n > free) warn.push(`Só cabem mais ${fmt(free)} anúncios: ${fmt(n - free)} ficam de fora. Cancele anúncios em Gerenciar ou aumente "Anúncios por conta" no Admin.`);
	if (noMarket) warn.push(`${fmt(noMarket)} sem preço no mercado ficam de fora.`);
	if (noPrice) warn.push(`${fmt(noPrice)} sem preço digitado ficam de fora.`);
	$('.mw-lote-warn').hidden = !warn.length;
	$('.mw-lote-warn').textContent = warn.join(' ');
	const go = $('.mw-lote-go');
	if (go && !go.classList.contains('confirm')) go.textContent = loteLabel();
	if (go) go.disabled = !!pending || !n || !free || !!loteRun;
}
const loteLabel = () => loteSum.n ? `Anunciar ${fmt(loteSum.n)} ${loteSum.n > 1 ? 'itens' : 'item'}` : 'Anunciar';

function runLote() {
	const jobs = [];
	for (const g of loteGroupsNow) {
		const p = lotePrice.get(g.sig) || 0;
		if (!g.ref?.P || p < 1) continue;
		for (const s of g.entries) jobs.push({ key: s.key, sig: g.sig, price: p });
	}
	runBatch(jobs);
}

function setProgress(i, n) {
	const box = $('.mw-lote-prog');
	if (box) {
		box.hidden = !n;
		box.querySelector('.ui-progress').style.setProperty('--v', `${n ? Math.round(i * 100 / n) : 0}%`);
		$('.mw-lote-progtxt').textContent = n ? `Anunciando ${fmt(i)} de ${fmt(n)}...` : '';
		$('.mw-lote-stop').hidden = !n;
		$('.mw-lote-go').hidden = !!n;
	}
	if (n) message(`Anunciando ${fmt(i)} de ${fmt(n)}...`);
}

/**
 * Anuncia uma lista de { key, sig, price } um por um. Erro num item não para os
 * outros; "anúncios cheios" para. Cada item é conferido de novo antes (assinatura).
 */
async function runBatch(jobs) {
	if (!jobs.length || busy || loteRun) return;
	busy = true;
	const run = loteRun = { stop: false };
	const fails = new Map();
	const fail = why => fails.set(why, (fails.get(why) || 0) + 1);
	let ok = 0, units = 0, zeny = 0, done = 0, full = false;
	for (const j of jobs) {
		if (run.stop) break;
		setProgress(++done, jobs.length);
		const cur = (sellSrc === 'm' && j.key[0] === 'm' ? sellFromInventory() : sellItems).find(s => s.key === j.key);
		if (!cur || sigOf(cur.item) !== j.sig) { fail('mudou na mochila'); continue; }
		if (ItemMarks.isLocked(cur.item)) { fail('travado'); continue; }
		const q = listQty(cur.item);
		try {
			const r = (await request(`anunciar ${j.key} ${q} ${j.price} ${saleLock()}`)).split('|');
			if (r[0] === 'ok') { ok++; units += q; zeny += q * j.price; picks.delete(j.key); }
			else {
				const why = r.slice(1).join('|') || 'recusado';
				fail(why);
				if (/anúncios\. Cancele/.test(why)) { full = true; break; }
			}
		} catch (e) { fail(e.message); }
	}
	const left = jobs.length - done;
	loteRun = null;
	busy = false;
	setProgress(0, 0);
	let msg = `Anunciou ${fmt(ok)} de ${fmt(jobs.length)}${ok ? ` (${fmt(units)} un., ${fmt(zeny)} z)` : ''}.`;
	if (run.stop && left) msg += ` Parado: ${fmt(left)} não enviados.`;
	if (full && left) msg += ` ${fmt(left)} não enviados.`;
	if (fails.size) msg += ' Falharam: ' + [...fails].map(([w, c]) => `${c}× ${w}`).join('; ');
	message(msg, fails.size || (run.stop && left) ? 'error' : 'ok');
	if (!pickMode) clearPicks();
	selectSell(null);
	await refreshSell();
	afterPickChange();
	refreshSaldo();
}

/** Item único com outros idênticos na mochila: "Anunciar os N iguais" (#529). */
function drawSame(s) {
	const box = $('.mw-sf-same');
	if (!box) return;
	box.textContent = '';
	const sig = sigOf(s.item);
	const same = sellItems.filter(x => sigOf(x.item) === sig);
	const other = sellItems.filter(x => x.item.ITID === s.item.ITID && sigOf(x.item) !== sig).length;
	if (same.length >= 2) {
		const units = same.reduce((n, x) => n + listQty(x.item), 0);
		const price = () => Math.max(1, Math.floor(+$('.mw-sf-price').value || 0));
		const label = `Anunciar os ${fmt(same.length)} iguais${units !== same.length ? ` (${fmt(units)} un.)` : ''}`;
		box.append(confirmButton(label, () => `${fmt(units)} × ${fmt(price())} = ${fmt(units * price())} z?`,
			() => runBatch(same.map(x => ({ key: x.key, sig, price: price() }))), 'mw-btn'));
	}
	if (other) box.append(el('small', '', `Mais ${fmt(other)} deste item com refino, cartas ou afixos diferentes: ☑ Selecionar → Mesmo ID.`));
}

async function anunciar() {
	if (!sellSel || busy) return;
	if (sellSel.key[0] === 'k') return anunciarDaKafra();
	if (sellSel.key[0] === 'm') {
		const current = sellFromInventory().find(s => s.key === sellSel.key);
		if (!current || ItemMarks.signature(current.item) !== sellSelSig) {
			selectSell(null);
			message('O item selecionado mudou na mochila. Escolha-o novamente.', 'error');
			return;
		}
		sellSel = current;
	}
	if (ItemMarks.isLocked(sellSel.item)) { message('Esse item está travado (Alt+clique na mochila destrava).', 'error'); return; }
	const q = sellQuantity();
	const p = Math.max(1, Math.floor(+$('.mw-sf-price').value || 0));
	busy = true;
	try {
		const r = (await request(`anunciar ${sellSel.key} ${q} ${p} ${saleLock()}`)).split('|');
		message(r.slice(1).join('|'), r[0] === 'ok' ? 'ok' : 'error');
	} catch (e) { message(e.message, 'error'); }
	busy = false;
	selectSell(null);
	refreshSell();
}

// ---------------------------------------------------------------- #751: vender dos depósitos da Kafra
// O servidor (@kafraui paginas/itens/tirar, third-party/inventario/casas.cpp) lista e tira os itens sem a Kafra aberta.
// Anunciar = tirar para a mochila pelo lote da Kafra (seguro contra queda) e anunciar dali, como um item da mochila.
const fromHex = h => new TextDecoder().decode(Uint8Array.from(String(h || '').match(/../g) || [], x => parseInt(x, 16)));
async function kafraAsk(line, timeout = 20000) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask('kafraui', line, timeout)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return text.slice(cut + 1);
}
const kafraNome = (page, nome) => UIManager.getComponent('Storage')?.stPageName?.(page) || fromHex(nome) || `Depósito ${page}`;
async function kafraPaginas() {
	const sel = $('.mw-src');
	if (!sel) return;
	try {
		const d = JSON.parse(await kafraAsk('paginas'));
		sel.querySelector('optgroup')?.remove();
		const g = document.createElement('optgroup');
		g.label = 'Kafra';
		for (const [page, nome, usados, max] of d.p || []) {
			const o = document.createElement('option');
			o.value = `k${page}`;
			o.textContent = `${kafraNome(page, nome)} (${fmt(usados)}/${fmt(max)})`;
			g.append(o);
		}
		sel.append(g);
		sel.value = sellSrc;
		if (sel.value !== sellSrc) { sellSrc = 'm'; sel.value = 'm'; }
	} catch (e) { /* sem a lista da Kafra: só Mochila e Armazém */ }
}
async function kafraItens(page) {
	const d = JSON.parse(await kafraAsk(`itens ${page}`, 30000));
	return (d.i || []).map(([chave, id, qtd, ref, attr, c0, c1, c2, c3, , opts]) =>
		({ key: `k${page}:${chave}`, fav: false, item: asClientItem(id, ref, attr, [c0, c1, c2, c3], opts, qtd, NaN) }));
}
const mesmoItem = (a, b) => a.ITID === b.ITID && (a.RefiningLevel || 0) === (b.RefiningLevel || 0)
	&& ['card1', 'card2', 'card3', 'card4'].every(c => (a.slot?.[c] || 0) === (b.slot?.[c] || 0));
/** Tira uma pilha da Kafra para a mochila pelo lote (seguro contra queda); devolve o resultado do lote ({n, q, cheio}). */
async function tirarDaKafra(page, chave, q) {
	const lote = globalThis.__kafraLote;
	if (!lote?.ouvir) throw Error('A ponte da Kafra não está disponível.');
	let para = null, t = 0;
	// o resultado do lote vem em @@event kafralote (pode chegar antes da resposta do pedido: escuta primeiro)
	const evento = new Promise((ok, falha) => {
		t = setTimeout(() => { para?.(); falha(Error('A Kafra não respondeu; confira a mochila e o depósito.')); }, 30000);
		para = lote.ouvir(text => {
			text = String(text);
			if (text.startsWith('vagas|')) return;
			clearTimeout(t); para(); para = null;
			const cut = text.indexOf('|');
			if (text.slice(0, cut) !== 'ok') { falha(Error(text.slice(cut + 1) || 'A Kafra recusou.')); return; }
			try { ok(JSON.parse(text.slice(cut + 1))); } catch (_e) { falha(Error('Resposta inválida da Kafra.')); }
		});
	});
	// #759: pedido recusado = nada vai chegar; para de escutar e de contar o tempo (antes a promessa rejeitava sozinha)
	try { await kafraAsk(`tirar ${page} ${chave} ${q}`); } catch (e) { clearTimeout(t); para?.(); evento.catch(() => {}); throw e; }
	return evento;
}
async function anunciarDaKafra() {
	const s = sellSel, [, page, chave] = s.key.match(/^k(\d+):(.+)$/) || [];
	const q = sellQuantity(), p = Math.max(1, Math.floor(+$('.mw-sf-price').value || 0));
	if (!page || !globalThis.__kafraLote?.ouvir) { message('A ponte da Kafra não está disponível.', 'error'); return; }
	busy = true;
	let tirado = 0;   // #756: unidades que saíram desta pilha da Kafra (a lista local perde só elas)
	try {
		// #759: o NPC confere antes (limite de anúncios, repetido, anúncio e ordem, Caixa) para o item não sair à toa
		const pode = (await request(`podeanunciar ${s.item.ITID}`)).split('|');
		if (pode[0] !== 'ok') throw Error(pode.slice(1).join('|') || 'Esse item não pode ser anunciado agora.');
		message('Tirando da Kafra para a mochila…');
		const antes = new Set(sellFromInventory().filter(x => mesmoItem(x.item, s.item)).map(x => x.key));
		const r = await tirarDaKafra(page, chave, q);
		if (!r.n) throw Error(r.cheio ? 'Não coube na mochila (vagas ou peso). Nada foi anunciado.' : 'O item já não estava no depósito. Atualize a lista.');
		tirado = r.q || q;
		// espera o item chegar na mochila (pacotes do pc_additem) e anuncia de lá
		let alvo = null;
		for (let i = 0; i < 20 && !alvo; i++) {
			await new Promise(ok => setTimeout(ok, 150));
			const cand = sellFromInventory().filter(x => mesmoItem(x.item, s.item));
			alvo = cand.find(x => !antes.has(x.key)) || cand.find(x => sellCount(x.item) >= Math.min(q, r.q || q)) || null;
		}
		if (!alvo) throw Error('O item saiu da Kafra e está na mochila, mas não consegui anunciá-lo daqui. Anuncie pela Mochila.');
		const n = Math.min(q, r.q || q, sellCount(alvo.item));
		const a = (await request(`anunciar ${alvo.key} ${n} ${p} ${saleLock()}`)).split('|');
		if (a[0] !== 'ok') throw Error(`O item está na mochila, mas o anúncio falhou: ${a.slice(1).join('|')}`);
		message(a.slice(1).join('|'), 'ok');
	} catch (e) { message(e.message, 'error'); }
	busy = false;
	selectSell(null);
	// #756: a página da Kafra (até ~300 KB) não volta inteira a cada anúncio: a pilha que saiu diminui ou some daqui.
	// Se nada saiu (ou a origem mudou no meio), pede a lista de novo como antes.
	if (tirado && sellSrc === `k${page}` && tiraDaLista(s.key, tirado)) { prunePicks(); drawSellGrid(); }
	else refreshSell();
	kafraPaginas();
}
/** Tira `q` unidades da linha `key` da grade do Vender; false se a linha não está mais lá. */
function tiraDaLista(key, q) {
	const i = sellItems.findIndex(x => x.key === key);
	if (i < 0) return false;
	const resta = sellCount(sellItems[i].item) - q;
	if (resta > 0) sellItems[i].item.count = resta;
	else sellItems.splice(i, 1);
	return true;
}

// #744: o mercado do item abre embaixo, no lugar das ordens do mercado (Fechar volta para elas)
let sellMkId = 0;
function abreSellMk(id) {
	const host = $('.mw-sell-mk');
	if (!host) return;
	sellMkId = id;
	$('.mw-ordtitle').hidden = true;
	$('.mw-orders').hidden = true;
	host.hidden = false;
	applySplit();
	MercadoItem.painel(host, id, {
		request, janela: $('#MercadoWindow'), embutido: true, fechar: fechaSellMk, fecharTexto: '× Voltar às ordens',
		titulo: `Mercado do item: <b>${baseName(id)}</b>`,
	});
}
function fechaSellMk() {
	sellMkId = 0;
	const host = $('.mw-sell-mk');
	if (host) { host.hidden = true; host.textContent = ''; }
	if ($('.mw-ordtitle')) $('.mw-ordtitle').hidden = false;
	if ($('.mw-orders')) $('.mw-orders').hidden = false;
}

async function refreshOrdens() {
	try {
		const p = (await request('ordens')).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida.');
		ordens = (p[1] || '').split(';').filter(Boolean).map(r => {
			const c = r.split(':');
			// pessoa:slot:item:qtd:preço:preço de mercado:npc paga:nome
			return { person: +c[0], slot: c[1], id: +c[2], qty: +c[3], price: +c[4], P: +c[5], npc: +c[6], seller: c.slice(7).join(':') };
		}).sort((a, b) => nomeCmp(baseName(a.id), baseName(b.id)) || b.price - a.price);
		drawOrdens();
	} catch (e) { message(e.message, 'error'); }
}

// #752: ordens dos comerciantes numa tabela por item (colunas ordenam); clicar abre as ofertas do item por cima, com Voltar.
// "Vender tudo" vende o que a mochila tem para as ofertas mais altas primeiro; no detalhe dá para marcar quais aceitar.
let ordItem = 0;                                   // item aberto no detalhe (0 = tabela)
const ordSort = { k: 'preco', d: -1 };             // coluna e sentido da tabela
const ordMarks = new Set();                        // ofertas marcadas no detalhe ("pessoa:slot")
const ordKey = o => `${o.person}:${o.slot}`;
/** Pilhas simples (sem refino/carta, não travadas) de um lugar: a mochila ou a origem escolhida no Vender. */
function ordPilhas(daOrigem = true) {
	const lockedIds = new Set(ItemMarks.lockedIds());
	return (daOrigem && sellSrc !== 'm' ? sellItems : sellFromInventory())
		.filter(x => !x.item.RefiningLevel && !x.item.slot?.card1 && !lockedIds.has(x.item.ITID));
}
const ordOrigem = () => sellSrc === 'm' ? 'na mochila' : sellSrc === 'w' ? 'no Armazém do Mercado' : 'nesse depósito da Kafra';
function ordHave() {
	// o que a origem escolhida no Vender tem (Mochila, Armazém do Mercado ou um depósito da Kafra) — ordens só aceitam item sem refino/carta
	const have = new Map();
	for (const x of ordPilhas()) have.set(x.item.ITID, (have.get(x.item.ITID) || 0) + sellCount(x.item));
	return have;
}
/** Ordens compram da mochila: traz da origem escolhida o que faltar para vender `quer` unidades numa pilha. */
async function ordTraz(id, quer) {
	if (sellSrc === 'm') return;
	const naMochila = () => Math.max(0, ...ordPilhas(false).filter(x => x.item.ITID === id).map(x => sellCount(x.item)));
	let falta = quer - naMochila();
	if (falta <= 0) return;
	message(sellSrc === 'w' ? 'Tirando do Armazém do Mercado para a mochila…' : 'Tirando da Kafra para a mochila…');
	const pilhas = ordPilhas().filter(x => x.item.ITID === id).sort((a, b) => sellCount(b.item) - sellCount(a.item));
	for (const x of pilhas) {
		if (falta <= 0) break;
		const n = Math.min(falta, sellCount(x.item));
		if (sellSrc === 'w') {
			const p = (await request(`sacar ${x.key.slice(1)} ${n}`)).split('|');
			if (p[0] !== 'ok') throw Error(p.slice(1).join('|') || 'O Armazém recusou.');
		} else {
			const [, page, chave] = x.key.match(/^k(\d+):(.+)$/) || [];
			const r = await tirarDaKafra(page, chave, n);
			if (!r.n) throw Error(r.cheio ? 'Não coube na mochila (vagas ou peso).' : 'O item já não estava no depósito. Atualize a lista.');
		}
		falta -= n;
	}
	// espera a mochila receber (pacotes do pc_additem)
	for (let i = 0; i < 20 && naMochila() < quer; i++) await new Promise(ok => setTimeout(ok, 150));
}
/** As ofertas mais altas primeiro até acabar o que tem: [[ordem, qtd], ...] e o total em zeny. */
function ordPlano(lista, tem) {
	const out = [];
	let z = 0;
	for (const o of [...lista].sort((a, b) => b.price - a.price)) {
		if (tem <= 0) break;
		const q = Math.min(o.qty, tem);
		out.push([o, q]); z += q * o.price; tem -= q;
	}
	return { out, z };
}
// #757: a tabela guarda a linha de cada item; a mochila mudar troca só "Você tem" e o botão dos itens que mudaram
const ordRows = new Map();   // id -> { g, tem: célula "Você tem", act: célula do botão }
let ordHaveUlt = new Map();  // o que a origem tinha no último desenho (id -> qtd)
function ordInvMudou() {
	if (!$('.mw-orders') || !ordens.length) return;
	const have = ordHave();
	const mudou = [];
	for (const id of new Set(ordens.map(o => o.id))) if ((have.get(id) || 0) !== (ordHaveUlt.get(id) || 0)) mudou.push(id);
	if (!mudou.length) return;   // o loot foi de item sem ordem: nada a fazer
	const onlyMine = $('.mw-ordmine')?.checked;
	// detalhe aberto de outro item, filtro "só o que tenho" ou ordem por "Você tem"/"Vender tudo": o desenho inteiro muda
	if (ordItem ? mudou.includes(ordItem) : (onlyMine || ordSort.k === 'tem' || ordSort.k === 'ganho')) return drawOrdens();
	ordHaveUlt = have;
	if (ordItem) return;
	for (const id of mudou) {
		const c = ordRows.get(id);
		if (!c) continue;
		c.g.tem = have.get(id) || 0;
		c.g.plano = ordPlano(c.g.lista, c.g.tem);
		ordCelulas(c);
	}
}
function ordCelulas(c) {
	const g = c.g;
	c.tem.textContent = g.tem ? fmt(g.tem) : '—';
	c.act.textContent = '';
	if (g.tem) {
		const n = g.plano.out.reduce((t, [, k]) => t + k, 0);
		const b = confirmButton(`Vender ${fmt(n)}`, () => `+${fmt(g.plano.z)} z?`, () => vendeTudo(g.id, g.plano.out), 'mw-btn');
		b.title = `Vende ${fmt(n)} para as ${g.plano.out.length} oferta(s) mais alta(s): +${fmt(g.plano.z)} z`;
		c.act.append(b);
	} else c.act.append(el('span', 'flat', '—'));
}
function drawOrdens() {
	const box = $('.mw-orders');
	if (!box) return;
	box.textContent = '';
	ordRows.clear();
	if (!ordens.length) { box.append(el('div', 'mw-empty', 'Nenhuma ordem de compra aberta agora.')); return; }
	const have = ordHave();
	ordHaveUlt = have;
	const res = $('.mw-ordres');
	if (res) {
		const z = ordens.reduce((t, o) => t + o.qty * o.price, 0);
		res.textContent = `${fmt(ordens.length)} ordens · ${fmt(z)} z reservados pelos comerciantes (pagam na hora, sem teto)`;
	}
	if (ordItem && ordens.some(o => o.id === ordItem)) return drawOrdItem(box, have);
	ordItem = 0;
	const q = ($('.mw-ordsearch')?.value || '').trim().toLowerCase();
	const onlyMine = $('.mw-ordmine')?.checked;
	const por = new Map();
	for (const o of ordens) {
		if (onlyMine && !have.get(o.id)) continue;
		let g = por.get(o.id);
		if (!g) por.set(o.id, g = { id: o.id, lista: [], qtd: 0, max: 0, P: o.P, npc: o.npc });
		g.lista.push(o); g.qtd += o.qty; g.max = Math.max(g.max, o.price);
	}
	let grupos = [...por.values()].filter(g => matches(baseName(g.id), terms(q)));
	if (!grupos.length) { box.append(el('div', 'mw-empty', onlyMine ? `Nenhuma ordem para itens que você tem ${ordOrigem()}.` : 'Nada com esse nome.')); return; }
	for (const g of grupos) { g.tem = have.get(g.id) || 0; g.plano = ordPlano(g.lista, g.tem); }
	const val = { nome: g => baseName(g.id), merc: g => g.lista.length, qtd: g => g.qtd, preco: g => g.max, pct: g => (g.P ? g.max / g.P : 0), tem: g => g.tem, ganho: g => g.plano.z };
	const f = val[ordSort.k] || val.preco;
	grupos.sort((a, b) => { const x = f(a), y = f(b); return (typeof x === 'string' ? nomeCmp(x, y) : x - y) * ordSort.d || nomeCmp(baseName(a.id), baseName(b.id)); });
	const head = el('div', 'mw-ogrow mw-oghead');
	head.append(el('span'));
	for (const [k, t, title] of [['nome', 'Item'], ['merc', 'Comerciantes', 'Quantos comerciantes querem comprar'], ['qtd', 'Querem', 'Quantidade total que pedem'],
		['preco', 'Maior oferta', 'O mais alto que algum comerciante paga (e quanto é do preço de mercado)'], ['tem', 'Você tem', `${ordOrigem()[0].toUpperCase()}${ordOrigem().slice(1)} (a origem escolhida acima), pilhas simples`], ['ganho', 'Vender tudo', 'Quanto recebe vendendo o que tem às ofertas mais altas']]) {
		const c = el('span', `ord${ordSort.k === k ? ' on' : ''}`, t);
		if (title) c.title = title;
		if (ordSort.k === k) c.dataset.seta = ordSort.d > 0 ? '▲' : '▼';
		c.addEventListener('click', () => { if (ordSort.k === k) ordSort.d = -ordSort.d; else { ordSort.k = k; ordSort.d = k === 'nome' ? 1 : -1; } drawOrdens(); });
		head.append(c);
	}
	box.append(head);
	for (const g of grupos) {
		const row = el('div', 'mw-ogrow');
		const pct = g.P ? Math.round(g.max * 100 / g.P) : 0;
		const preco = el('span', 'mw-price', `${fmt(g.max)} z`);
		const cmp = el('span', 'mw-cmp', `${pct ? `${pct}% do mercado` : ''}${g.npc ? ` · NPC ${fmt(g.npc)}` : ''}`);
		if (g.npc && g.max > g.npc) cmp.classList.add('up');
		preco.append(cmp);
		const act = el('span', 'mw-buy');
		act.addEventListener('click', e => e.stopPropagation());
		const c = { g, tem: el('span', ''), act };
		ordCelulas(c);
		ordRows.set(g.id, c);
		row.append(iconBox(g.id), el('span', 'mw-name', baseName(g.id)), el('span', '', fmt(g.lista.length)), el('span', '', fmt(g.qtd)), preco,
			c.tem, act);
		ItemTooltip.attach(row.children[0], g.id);
		ItemTooltip.attach(row.children[1], g.id);
		row.title = 'Clique para ver as ofertas deste item';
		row.addEventListener('click', () => { ordItem = g.id; ordMarks.clear(); drawOrdens(); box.scrollTop = 0; });
		row.addEventListener('contextmenu', e => itemInfo(g.id, e));
		box.append(row);
	}
}
function drawOrdItem(box, have) {
	const id = ordItem, lista = ordens.filter(o => o.id === id).sort((a, b) => b.price - a.price);
	const tem = have.get(id) || 0;
	for (const k of [...ordMarks]) if (!lista.some(o => ordKey(o) === k)) ordMarks.delete(k);
	const bar = el('div', 'mw-odbar');
	const voltar = el('button', 'mw-btn', '‹ Voltar');
	voltar.addEventListener('click', () => { ordItem = 0; ordMarks.clear(); drawOrdens(); });
	const nome = el('b', '', baseName(id));
	ItemTooltip.attach(nome, id);
	const total = lista.reduce((t, o) => t + o.qty, 0);
	bar.append(voltar, iconBox(id), nome, el('span', 'mw-cmp', `${fmt(lista.length)} comerciante(s) querem ${fmt(total)} · você tem ${fmt(tem)}`));
	const todas = el('input'); todas.type = 'checkbox'; todas.title = 'Marcar todas';
	// #757: marcar uma oferta refaz só os dois botões da barra (antes redesenhava a tela inteira)
	let bM = null, bT = null;
	const botoes = () => {
		const marcadas = lista.filter(o => ordMarks.has(ordKey(o)));
		const planoM = ordPlano(marcadas, tem), planoT = ordPlano(lista, tem);
		const nM = planoM.out.reduce((t, [, k]) => t + k, 0), nT = planoT.out.reduce((t, [, k]) => t + k, 0);
		const m = confirmButton(marcadas.length ? `Vender às marcadas (${fmt(nM)})` : 'Vender às marcadas', () => `+${fmt(planoM.z)} z?`, () => vendeTudo(id, planoM.out), 'mw-btn', () => nM > 0);
		m.disabled = !nM;
		const t = confirmButton(`Vender tudo (${fmt(nT)})`, () => `+${fmt(planoT.z)} z?`, () => vendeTudo(id, planoT.out), 'mw-btn buy', () => nT > 0);
		t.disabled = !nT;
		t.title = 'Vende o que você tem às ofertas mais altas primeiro';
		if (bM) { bM.replaceWith(m); bT.replaceWith(t); } else bar.append(m, t);
		bM = m; bT = t;
		todas.checked = marcadas.length === lista.length && lista.length > 0;
	};
	botoes();
	box.append(bar);
	const head = el('div', 'mw-odrow mw-oghead');
	const linhas = [];
	todas.addEventListener('change', () => {
		ordMarks.clear();
		if (todas.checked) for (const o of lista) ordMarks.add(ordKey(o));
		for (const l of linhas) { l.ck.checked = todas.checked; l.row.classList.toggle('on', todas.checked); }
		botoes();
	});
	head.append(todas, el('span', '', 'Comerciante'), el('span', '', 'Quer'), el('span', '', 'Paga por unidade'), el('span', '', 'Total'), el('span'));
	box.append(head);
	for (const o of lista) {
		const row = el('div', `mw-odrow${ordMarks.has(ordKey(o)) ? ' on' : ''}`);
		const ck = el('input'); ck.type = 'checkbox'; ck.checked = ordMarks.has(ordKey(o));
		ck.addEventListener('change', () => { if (ck.checked) ordMarks.add(ordKey(o)); else ordMarks.delete(ordKey(o)); row.classList.toggle('on', ck.checked); botoes(); });
		linhas.push({ row, ck });
		const pct = o.P ? Math.round(o.price * 100 / o.P) : 0;
		const preco = el('span', 'mw-price', `${fmt(o.price)} z`);
		const cmp = el('span', 'mw-cmp', `${pct ? `${pct}% do mercado` : ''}${o.npc ? ` · NPC ${fmt(o.npc)}` : ''}`);
		if (o.npc && o.price > o.npc) cmp.classList.add('up');
		preco.append(cmp);
		const act = el('span', 'mw-buy');
		if (tem) {
			const n = Math.min(o.qty, tem);
			act.append(confirmButton(`Vender ${fmt(n)}`, () => `+${fmt(n * o.price)} z?`, () => vendeTudo(id, [[o, n]]), 'mw-btn'));
		} else act.append(el('span', 'flat', 'não tem'));
		row.append(ck, el('span', 'mw-seller', o.seller), el('span', '', fmt(o.qty)), preco, el('span', 'mw-price mw-total', `${fmt(o.qty * o.price)} z`), act);
		row.addEventListener('click', e => { if (e.target.closest('button, input')) return; ck.checked = !ck.checked; ck.dispatchEvent(new Event('change')); });
		box.append(row);
	}
}

/** Vende para várias ofertas em sequência (a mochila é relida a cada uma); para no primeiro erro. */
async function vendeTudo(id, plano) {
	if (busy || !plano.length) return;
	if (ItemMarks.lockedIds().includes(id)) { message('Esse item está travado na mochila (Alt+clique destrava).', 'error'); return; }
	busy = true;
	let feitas = 0, unid = 0, z = 0, erro = '';
	const deFora = sellSrc !== 'm';
	try { await ordTraz(id, plano.reduce((t, [, q]) => t + q, 0)); } catch (e) { erro = e.message; }
	const simples = () => sellFromInventory().filter(x => x.item.ITID === id && !x.item.RefiningLevel && !x.item.slot?.card1);
	const naMochila = () => simples().reduce((t, x) => t + sellCount(x.item), 0);
	for (const [o, q] of erro ? [] : plano) {
		// a ordem pede a quantidade numa pilha só: usa a maior pilha da mochila
		const pilha = Math.max(0, ...simples().map(x => sellCount(x.item)));
		const n = Math.min(q, pilha);
		if (n < 1) break;
		const antes = naMochila();
		try {
			const r = (await request(`venderordem ${o.person} ${o.slot} ${n} ${saleLock()}`)).split('|');
			if (r[0] !== 'ok') { erro = r.slice(1).join('|'); break; }
			// #760: conta o que o servidor vendeu de fato (a ordem pode ter levado menos)
			const k = +(/Vendido: (\d+)x/.exec(r[1] || '')?.[1] || n);
			feitas++; unid += k; z += k * o.price;
			// #760: espera a mochila refletir a venda antes de ler a próxima pilha (antes: 120 ms fixos, e com a
			// mochila atrasada pedia mais do que tinha e parava com um "Parou" falso)
			for (let i = 0; i < 25 && naMochila() > antes - k; i++) await new Promise(ok => setTimeout(ok, 80));
		} catch (e) { erro = e.message; break; }
	}
	busy = false;
	const sobra = deFora && (erro || !feitas) ? ' O que saiu e não foi vendido ficou na mochila.' : '';
	if (feitas) message(`Vendido: ${fmt(unid)}x ${baseName(id)} para ${feitas} oferta(s) por ${fmt(z)} z.${erro ? ` Parou: ${erro}${sobra}` : ''}`, erro ? 'error' : 'ok');
	else if (erro) message(erro + sobra, 'error');
	ordMarks.clear();
	await refreshSell();
	await refreshOrdens();
	refreshSaldo();
	if (deFora) kafraPaginas();
}

async function sellToOrder(o, q) { return vendeTudo(o.id, [[o, q]]); }

// ---------------------------------------------------------------------------
// Gerenciar: saldo, meus anúncios, minhas ordens, histórico
// ---------------------------------------------------------------------------
const when = ts => new Date(ts * 1000).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const TIPO = { V: 'Vendeu', O: 'Ordem cheia', A: 'Anunciou', X: 'Cancelou' };
// preço unitário e total (preço × quantidade) em colunas separadas (#215)
function priceCells(price, qty) {
	return [el('span', 'mw-price', `${fmt(price)} z`), el('span', 'mw-price mw-total', `${fmt(price * qty)} z`)];
}
// cabeçalho das listas do Gerenciar
function mhead(last) {
	const row = el('div', 'mw-mrow mw-mhead');
	row.append(el('span'), el('span', '', 'Item'), el('span', '', 'Data'), el('span', '', 'Qtd'), el('span', '', 'Preço un.'), el('span', '', 'Total'), el('span', '', last));
	return row;
}

async function refreshSaldo() {
	try {
		const p = (await request('meus')).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida.');
		meus.saldo = +p[1];
		meus.zeny = +p[2];
		setSide(meus.zeny);
		meus.an = (p[3] || '').split(';').filter(Boolean).map(r => {
			const c = r.split(':');
			// n:item:qtd:preço:ref:atr:c1:c2:c3:c4:opções:criado
			return { n: c[0], item: asClientItem(+c[1], +c[4], +c[5], [+c[6], +c[7], +c[8], +c[9]], c[10], +c[2]), qty: +c[2], price: +c[3], at: +c[11] };
		});
		meus.or = (p[4] || '').split(';').filter(Boolean).map(r => {
			const c = r.split(':');
			return { n: c[0], id: +c[1], qty: +c[2], price: +c[3], at: +c[4] };
		});
		meus.hi = (p[5] || '').split(';').filter(Boolean).map(r => {
			const c = r.split(':');
			return { at: +c[0], tipo: c[1], id: +c[2], qty: +c[3], price: +c[4] };
		}).sort((a, b) => b.at - a.at);
		maxAn = +p[6] || maxAn;   // anuncios_max (servidor novo manda no fim)
		for (const s of ['.mw-saldo', '.mw-saldo2']) if ($(s)) $(s).textContent = `${fmt(meus.saldo)} z`;
		drawReserva();
		if (tab === 'gerenciar') drawMeus();
		if (loteOn() && !loteRun) loteTotals();
	} catch (e) { message(e.message, 'error'); }
}

// #721: o zeny das ordens abertas já saiu (do saldo do Mercado, o resto da mochila) e fica preso nelas.
function drawReserva() {
	const total = (meus.or || []).reduce((s, o) => s + o.qty * o.price, 0);
	const saldo = $('.mw-saldo');
	if (!saldo) return;
	let r = $('.mw-reserva');
	if (!r) { r = el('div', 'mw-reserva'); r.innerHTML = '<span class="rl">Em ordens <em></em></span><span class="rv"></span>'; saldo.after(r); }
	r.hidden = !total;
	const n = meus.or.length;
	r.querySelector('em').textContent = n;
	r.querySelector('.rv').textContent = `${fmt(total)} z`;
	r.setAttribute('aria-label', `${fmt(total)} z reservados em ${n} ${n === 1 ? 'ordem' : 'ordens'}`);
	r.title = 'Saiu na hora em que você criou a ordem. Volta para o saldo do Mercado se você cancelar; o que encher vira item no Armazém.';
}

function drawMeus() {
	const box = $('.mw-mlist');
	if (!box) return;
	box.textContent = '';
	root().querySelectorAll('.mw-sub[data-sub]').forEach(b => b.classList.toggle('on', b.dataset.sub === sub));   // só as abas do Gerenciar (não as do mercado do item)
	const empty = t => box.append(el('div', 'mw-empty', t));
	if (sub === 'anuncios') {
		if (!meus.an.length) return empty('Nenhum anúncio. Anuncie pela aba Vender: os compradores do mercado compram com o tempo, e o zeny cai no seu saldo.');
		box.append(mhead(''));
		for (const a of meus.an) {
			const row = el('div', 'mw-mrow');
			const act = el('span', 'mw-buy');
			act.append(confirmButton('Cancelar', () => 'Voltar ao Armazém?', () => manage(`cancelar ${a.n}`), 'mw-btn'));
			row.append(iconBox(a.item.ITID), el('span', 'mw-name', itemName(a.item)), el('span', 'mw-seller', when(a.at)), el('span', '', fmt(a.qty)), ...priceCells(a.price, a.qty), act);
			ItemTooltip.attach(row.children[1], () => a.item);
			row.addEventListener('contextmenu', e => itemInfo(a.item, e));
			box.append(row);
		}
	} else if (sub === 'ordens') {
		if (!meus.or.length) return empty('Nenhuma ordem. Crie pelo detalhe de um item na aba Comprar: os vendedores do mercado enchem com o tempo e os itens chegam no Armazém.');
		box.append(mhead(''));
		// #743: clicar na ordem abre embaixo a edição e o mercado do item; o preço mostra quanto é do mercado
		if (ordSel && !meus.or.some(o => o.n === ordSel)) fechaOrdSel();
		const precosOrdens = precosDe([...new Set(meus.or.map(o => o.id))]);
		for (const o of meus.or) {
			const row = el('div', `mw-mrow mw-pick${o.n === ordSel ? ' on' : ''}`);
			row.dataset.n = o.n;
			const act = el('span', 'mw-buy');
			act.append(confirmButton('Cancelar', () => `+${fmt(o.qty * o.price)} z?`, () => manage(`cancelarordem ${o.n}`), 'mw-btn'));
			act.addEventListener('click', e => e.stopPropagation());
			const [pc, tot] = priceCells(o.price, o.qty);
			const cmp = el('span', 'mw-cmp', '…');
			pc.append(cmp);
			// #757: os preços de todas as ordens vêm juntos (precos, 20 por pedido), não um precoref por ordem
			precosOrdens.then(m => {
				const P = m.get(o.id);
				if (!P) { cmp.textContent = ''; return; }
				const pct = Math.round(o.price * 100 / P);
				cmp.textContent = `${pct}% do mercado`;
				cmp.classList.toggle('down', pct < 100);
				cmp.classList.toggle('up', pct >= 100);
				cmp.title = `Preço de mercado agora: ${fmt(P)} z`;
			});
			row.append(iconBox(o.id), el('span', 'mw-name', baseName(o.id)), el('span', 'mw-seller', when(o.at)), el('span', '', fmt(o.qty)), pc, tot, act);
			ItemTooltip.attach(row.children[0], o.id);
			ItemTooltip.attach(row.children[1], o.id);
			row.addEventListener('click', () => abreOrdSel(o));
			box.append(row);
		}
	} else {
		if (!meus.hi.length) return empty('Nada ainda.');
		box.append(mhead('Tipo'));
		for (const h of meus.hi) {
			const row = el('div', `mw-mrow${novoDesde && h.at >= novoDesde && (h.tipo === 'V' || h.tipo === 'O') ? ' mw-novo' : ''}`);
			const tag = el('span', `mw-tag ${h.tipo}`, TIPO[h.tipo] || h.tipo);
			row.append(iconBox(h.id), el('span', 'mw-name', baseName(h.id)), el('span', 'mw-seller', when(h.at)), el('span', '', fmt(h.qty)), ...priceCells(h.price, h.qty), tag);
			ItemTooltip.attach(row.children[1], h.id);
			box.append(row);
		}
	}
}

// ---------------------------------------------------------------- #743: editar a ordem pelo Gerenciar
const refMemo = new Map();   // id -> { t, r }: o preço de referência por 60 s (a lista pede um por ordem)
function refCache(id) {
	const c = refMemo.get(id);
	if (c && Date.now() - c.t < 60000) return c.r;
	const r = refOf(id);
	refMemo.set(id, { t: Date.now(), r });
	return r;
}
/** #757: preço de mercado de vários itens em lote (`precos`, 20 ids por pedido: cabe nos 254 bytes), guardado por 60 s. */
const precoMemo = new Map();   // id -> { t, P }
async function precosDe(ids) {
	const out = new Map(), agora = Date.now(), falta = [];
	for (const id of ids) {
		const c = precoMemo.get(id);
		if (c && agora - c.t < 60000) out.set(id, c.P); else falta.push(id);
	}
	for (let i = 0; i < falta.length; i += 20) {
		const chunk = falta.slice(i, i + 20);
		try {
			const p = (await request(`precos ${chunk.join(',')}`, 20000)).split('|');
			if (p[0] !== 'ok') continue;
			for (const r of (p[1] || '').split(';').filter(Boolean)) {
				const [id, P] = r.split(',').map(Number);
				out.set(id, P);
				precoMemo.set(id, { t: agora, P });
			}
		} catch (e) { /* sem preço: a célula fica vazia */ }
	}
	return out;
}
let ordSel = '';
function fechaOrdSel() {
	ordSel = '';
	const pg = $('.mw-page[data-page="gerenciar"]');
	pg?.querySelectorAll('.mw-oedit, .mk, .mk-split').forEach(n => n.remove());
	root().querySelectorAll('.mw-mrow.mw-pick.on').forEach(r => r.classList.remove('on'));
}
function abreOrdSel(o) {
	const pg = $('.mw-page[data-page="gerenciar"]');
	if (!pg) return;
	if (ordSel === o.n && pg.querySelector('.mw-oedit')) return;
	fechaOrdSel();
	ordSel = o.n;
	root().querySelectorAll('.mw-mrow.mw-pick').forEach(r => r.classList.toggle('on', r.dataset.n === o.n));
	const pr = MercadoItem.painel(pg, o.id, {
		request, janela: $('#MercadoWindow'), altura: position.mkg || 260, fechar: fechaOrdSel,
		titulo: `Mercado do item: <b>${baseName(o.id)}</b>`,
		salvaAltura: h => { position.mkg = h; position.save?.(); },
	});
	// a barra de edição fica entre a divisória e o painel
	const bar = el('div', 'mw-oedit');
	bar.innerHTML = `<b>Editar ordem</b><span>Qtd</span><input class="q" type="number" min="1"><span>× Preço</span><input class="p" type="number" min="1"><span class="pcts"></span><button class="mw-btn buy go">Atualizar ordem</button><span class="dica"></span>`;
	const iq = bar.querySelector('.q'), ip = bar.querySelector('.p'), dica = bar.querySelector('.dica'), go = bar.querySelector('.go');
	UiTheme.numMask(iq, { min: 1 }); UiTheme.numMask(ip, { min: 1 });
	iq.value = String(o.qty); ip.value = String(o.price);
	(pg.querySelector('.mk-split') || pg.lastElementChild).before(bar);
	let ref = null, mk = null, armed = 0;
	const desarma = () => { if (armed) { clearTimeout(armed); armed = 0; } go.classList.remove('confirm'); go.textContent = 'Atualizar ordem'; };
	const desenha = () => {
		desarma();
		const q = Math.max(1, Math.floor(+iq.value || 1)), p = Math.max(1, Math.floor(+ip.value || 1));
		const partes = [];
		if (ref?.P) {
			const pct = Math.round(o.price * 100 / ref.P);
			partes.push(pct < 100 ? `<span class="up">O mercado subiu: a sua ordem paga ${pct}% do preço de agora (${fmt(ref.P)} z).</span>`
				: `<span class="ok">A sua ordem paga ${pct}% do mercado (${fmt(ref.P)} z).</span>`);
		}
		const bids = mk?.b || [];
		const frente = bids.filter(b => b[0] > p).length;
		if (mk) partes.push(frente ? `${frente} ordem(ns) acima de ${fmt(p)} z` : `com ${fmt(p)} z a sua seria a maior ordem`);
		const dif = p * q - o.price * o.qty;
		if (dif) partes.push(dif > 0 ? `reserva mais ${fmt(dif)} z` : `devolve ${fmt(-dif)} z ao saldo`);
		partes.push('atualizar recria a ordem: ela vai para o fim da fila de quem paga o mesmo preço');
		dica.innerHTML = partes.join(' · ');
		go.disabled = q === o.qty && p === o.price;
	};
	const pcts = bar.querySelector('.pcts');
	for (const f of [0.8, 1, 1.3, 1.6, 2]) {
		const b = el('button', 'mw-sub', `${Math.round(f * 100)}%`);
		b.title = `${Math.round(f * 100)}% do preço de mercado`;
		b.addEventListener('click', () => { if (ref?.P) { ip.value = String(Math.round(ref.P * f)); desenha(); } });
		pcts.append(b);
	}
	iq.addEventListener('input', desenha);
	ip.addEventListener('input', desenha);
	go.addEventListener('click', async () => {
		const q = Math.max(1, Math.floor(+iq.value || 1)), p = Math.max(1, Math.floor(+ip.value || 1));
		if (!armed) {
			armed = setTimeout(desarma, 3500);
			go.classList.add('confirm');
			go.textContent = `${fmt(q)} × ${fmt(p)} z?`;
			return;
		}
		desarma();
		if (busy) return;
		busy = true;
		go.disabled = true;
		try {
			// o motor não edita ordem: cancela (o zeny volta ao saldo) e cria de novo com os números novos
			const c = (await request(`cancelarordem ${o.n}`)).split('|');
			if (c[0] !== 'ok') throw Error(c.slice(1).join('|') || 'Não deu para cancelar a ordem.');
			const r = (await request(`ordem ${o.id} ${q} ${p}`)).split('|');
			if (r[0] !== 'ok') throw Error(`A ordem antiga foi cancelada (o zeny voltou ao saldo), mas a nova não foi criada: ${r.slice(1).join('|')}`);
			message(`Ordem atualizada: ${fmt(q)} × ${fmt(p)} z.`, 'ok');
		} catch (e) { message(e.message, 'error'); }
		busy = false;
		refMemo.delete(o.id);
		await refreshSaldo();
		// segue com a ordem nova aberta (a mais recente do mesmo item e preço)
		const nova = meus.or.filter(x => x.id === o.id && x.price === p).sort((a, b) => b.at - a.at)[0];
		if (nova) abreOrdSel(nova); else fechaOrdSel();
	});
	desenha();
	refCache(o.id).then(r => { if (ordSel === o.n) { ref = r; desenha(); } });
	pr.then(d => { if (d && ordSel === o.n) { mk = d.m; desenha(); } });
}

async function manage(line) {
	if (busy) return;
	busy = true;
	try {
		const r = (await request(line)).split('|');
		message(r.slice(1).join('|'), r[0] === 'ok' ? 'ok' : 'error');
	} catch (e) { message(e.message, 'error'); }
	busy = false;
	refreshSaldo();
}

async function moveZeny(dep) {
	const v = Math.floor(+$('.mw-zval').value || 0);
	if (v < 1) { message('Digite um valor.', 'error'); return; }
	await manage(`${dep ? 'zdep' : 'zsac'} ${v}`);
	$('.mw-zval').value = '';
}

// ---------------------------------------------------------------------------
// Tamanho da janela e divisória das ordens (persistidos)
// ---------------------------------------------------------------------------
function applySize(w, h) {
	const host = MercadoWindow._host;
	const body = $('.mw-body');
	if (!host || !body) return;
	const cw = Math.round(Math.min(SIZE.maxW, Math.max(SIZE.w, Number(w) || SIZE.w)));
	const ch = Math.round(Math.min(SIZE.maxH, Math.max(SIZE.h, Number(h) || SIZE.h)));
	host.style.width = `${cw}px`;
	body.style.height = `${ch}px`;
	applySplit();
}
function applySplit() {
	const box = $('.mw-orders');
	const body = $('.mw-body');
	if (!box || !body) return;
	const h = body.offsetHeight || position.h;
	box.style.height = `${Math.round(Math.min(h - 220, Math.max(60, h * position.ord)))}px`;
	// #744: o mercado do item embutido ocupa a área das ordens (mais o título delas)
	const smk = $('.mw-sell-mk');
	if (smk) smk.style.height = `${parseInt(box.style.height, 10) + 34}px`;
}
// divisória vertical entre as categorias e a lista (aba Comprar)
function initCatSplit() {
	const cats = $('.mw-cats');
	cats.style.width = `${position.catW}px`;
	$('.mw-vsplit').addEventListener('mousedown', event => {
		event.preventDefault();
		event.stopImmediatePropagation();
		const host = MercadoWindow._host;
		const scale = (host.getBoundingClientRect().width / host.offsetWidth) || 1;
		const sx = event.clientX, sw = cats.offsetWidth;
		const move = ev => {
			const nw = Math.round(Math.min(420, Math.max(110, sw + (ev.clientX - sx) / scale)));
			cats.style.width = `${nw}px`;
			position.catW = nw;
		};
		const up = () => {
			document.removeEventListener('mousemove', move, true);
			document.removeEventListener('mouseup', up, true);
			position.save?.();
		};
		document.addEventListener('mousemove', move, true);
		document.addEventListener('mouseup', up, true);
	});
	$('.mw-vsplit').addEventListener('dblclick', () => { position.catW = 150; cats.style.width = '150px'; position.save?.(); });
}

function initResize() {
	initCatSplit();
	const handle = $('.mw-resize');
	handle.addEventListener('mousedown', event => {
		event.preventDefault();
		event.stopImmediatePropagation();
		const host = MercadoWindow._host;
		const body = $('.mw-body');
		const scale = (host.getBoundingClientRect().width / host.offsetWidth) || 1;  // escala da HUD
		const sx = event.clientX, sy = event.clientY, sw = host.offsetWidth, sh = body.offsetHeight;
		const move = ev => applySize(sw + (ev.clientX - sx) / scale, sh + (ev.clientY - sy) / scale);
		const up = () => {
			document.removeEventListener('mousemove', move, true);
			document.removeEventListener('mouseup', up, true);
			position.w = host.offsetWidth;
			position.h = body.offsetHeight;
			position.save?.();
		};
		document.addEventListener('mousemove', move, true);
		document.addEventListener('mouseup', up, true);
	});
	handle.addEventListener('dblclick', () => {
		position.w = SIZE.w;
		position.h = SIZE.h;
		position.save?.();
		applySize(SIZE.w, SIZE.h);
	});
	// divisória entre os anúncios e as ordens de compra (aba Vender)
	$('.mw-split').addEventListener('mousedown', event => {
		event.preventDefault();
		event.stopImmediatePropagation();
		const box = $('.mw-orders');
		const body = $('.mw-body');
		const host = MercadoWindow._host;
		const scale = (host.getBoundingClientRect().width / host.offsetWidth) || 1;
		// a altura vem do estilo: com o mercado do item aberto (#744) as ordens ficam escondidas (offsetHeight 0)
		const sy = event.clientY, sh = parseInt(box.style.height, 10) || box.offsetHeight, bh = body.offsetHeight;
		const move = ev => {
			const nh = Math.min(bh - 220, Math.max(60, sh - (ev.clientY - sy) / scale));
			position.ord = nh / bh;
			applySplit();
		};
		const up = () => {
			document.removeEventListener('mousemove', move, true);
			document.removeEventListener('mouseup', up, true);
			position.save?.();
		};
		document.addEventListener('mousemove', move, true);
		document.addEventListener('mouseup', up, true);
	});
}

// ---------------------------------------------------------------------------
// Admin (GM): ajustes do mercado ao vivo e ações
// ---------------------------------------------------------------------------
const ADM = {
	tick_seg: ['Intervalo do tick', 'segundos entre dois ciclos do mercado (preço, demanda, lojas, seus anúncios)'],
	rotacao_min: ['Tempo de loja aberta', 'minutos que cada loja fica aberta (±12%)'],
	fechada_min_pct: ['Fechada (mínimo)', '% do tempo aberta que a loja fica fechada, no mínimo'],
	fechada_max_pct: ['Fechada (máximo)', '% do tempo aberta que a loja fica fechada, no máximo'],
	troca_tema_pct: ['Troca de tema ao reabrir', '% de chance de a loja mudar o que vende'],
	parado_h: ['Servidor parado', 'horas desligado para todas as lojas reabrirem em fase nova'],
	vendedores: ['Vendedores fake', 'pessoas que vendem (só cria; diminuir esconde)'],
	compradores: ['Compradores fake', 'pessoas com loja de compra (ordens)'],
	armazem_slots: ['Slots do Armazém', 'itens diferentes no Armazém do Mercado (por conta)'],
	anuncios_max: ['Anúncios por conta', 'quantos anúncios seus ao mesmo tempo'],
	ritmo: ['Ritmo (1 a 3)', 'conservador / normal / generoso: base dos números abaixo'],
	demanda_pct: ['Demanda (%)', 'multiplica os compradores por dia'],
	oferta_pct: ['Oferta (%)', 'reposição das lojas e vendedores que enchem suas ordens'],
	spread_pct: ['Spread (%)', 'quanto as ordens fake pagam abaixo do preço de mercado'],
	mvp_loja_pct: ['Carta de MVP: chance em loja', '% de vezes que uma carta de MVP sorteada entra na loja fake'],
	mvp_oferta_pct: ['Carta de MVP: vendedores das suas ordens', '% dos vendedores/dia normais que enchem ordens de carta de MVP'],
	mvp_ordem_pct: ['Carta de MVP: preço mínimo da ordem', '% do preço de mercado para a ordem ser aceita sempre (abaixo cai 2× mais rápido)'],
	mvp_demanda_pct: ['Carta de MVP: compradores dos seus anúncios', '% dos compradores/dia normais para cartas de MVP'],
	carta_preco_pct: ['Preço das cartas (%)', 'multiplica o preço de referência de todas as cartas (500 = 5×)'],
	carta_mvp_preco_pct: ['Preço das cartas de MVP (%)', 'multiplica o preço das cartas que MVP dropa (1000 = 10×)'],
	sealed_preco_pct: ['Preço das cartas Sealed (%)', '% sobre o preço da carta normal correspondente (150 = 50% mais cara)'],
	costume_preco_pct: ['Preço das costumes (%)', 'multiplica o preço de referência das costumes (a tabela kRO é de item de cash; 2 = 2%)'],
	shadow_preco_pct: ['Preço das shadow gear (%)', 'multiplica o preço de referência das shadow gear (20 = 20%)'],
	anuncio_repetido: ['Anunciar item já anunciado (0/1)', '1 = pode criar outro anúncio de um item que já tem anúncio seu; 0 = um anúncio por item'],
	anuncio_e_ordem: ['Anúncio e ordem do mesmo item (0/1)', '1 = pode vender e ter ordem de compra do mesmo item ao mesmo tempo; 0 = bloqueia (proteção)'],
	extras_peso: ['Itens extras: frequência nas lojas', 'peso do tema dos itens marcados em Preço de itens › "Lojas fake vendem"; os temas normais têm peso 1 a 3 (0 = nenhuma loja vende os extras)'],
	lote_k_pct: ['Tamanho das compras (%)', 'quantas unidades cada comprador leva dos seus anúncios; item mais procurado sai em compras maiores. 50 = padrão (~5 un. num item comum), 100 = o dobro, 0 = sempre 1 unidade'],
	lote_valor_base: ['Gasto máximo por compra', 'zeny que um comprador gasta numa compra; item caro sai em menos unidades (não depende do nível)'],
	lote_max: ['Compra média máxima (unidades)', 'limite da compra média de um comprador; atacadistas podem levar até 4× isso'],
	atacado_pct: ['Compradores atacadistas (%)', 'chance de um comprador levar de 2× a 4× a compra média']
};
async function refreshAdmin() {
	try {
		const p = (await request('admin')).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida.');
		$('.mw-adm-info').textContent = `${p[2]} vendedores e ${p[3]} compradores abertos · próxima troca em ${dur(+p[4])} · último tick há ${dur(+p[5])} · store ${fmt(Math.round(+p[6] / 1024))} KiB`;
		// #725: seções com explicação, valor em uso, padrão e um rascunho salvo de uma vez (MercadoAdmin.js)
		const linhas = (p[1] || '').split(';').filter(Boolean).map(r => {
			const [key, val, lo, hi, custom, pad] = r.split(',');
			return { key, val: +val, lo: +lo, hi: +hi, custom: custom === '1', pad: pad === undefined ? undefined : +pad };
		});
		const rates = (p[7] || '').split(',').filter(Boolean).map(Number);
		MercadoAdmin.desenha($('.mw-adm-list'), linhas, rates.length ? rates : null, { request, message, salvo: () => {} });
	} catch (e) { message(e.message, 'error'); }
}
async function adminCall(line) {
	if (busy) return;
	busy = true;
	message('Trabalhando…');
	let ok = false;
	try {
		const r = (await request(line)).split('|');
		ok = r[0] === 'ok';
		message(r.slice(1).join('|'), ok ? 'ok' : 'error');   // aviso no alto da janela (#781)
	} catch (e) { message(e.message, 'error'); }
	busy = false;
	refreshAdmin();
	// preços, ofertas, saldo e lojas mudaram: a janela já mostra o mercado novo (antes só ao trocar de aba)
	if (ok) refreshLista(true);
}
function initAdmin() {
	$('.mw-adm-refresh').addEventListener('click', refreshAdmin);
	$('.mw-adm-tick').addEventListener('click', () => adminCall('adminacao tick'));
	$('.mw-adm-ffgo').addEventListener('click', () => adminCall(`adminacao ff ${Math.max(1, Math.floor(+$('.mw-adm-ffh').value || 1))}`));
	$('.mw-adm-slot-girar').replaceWith(confirmButton('Renovar todas as lojas', () => 'Renovar todas agora?', () => adminCall('adminacao girar'), 'mw-btn'));
	$('.mw-adm-slot-reset').replaceWith(confirmButton('Recriar o mercado do zero', () => 'Apaga lojas e preços. Certeza?', () => adminCall('adminacao reset'), 'mw-btn'));
}

// ---------------------------------------------------------------------------
// Admin > Preço de itens: busca (nomes do client) e ajuste de preço/demanda
// ---------------------------------------------------------------------------
let admSub = 'ajustes';
let aiItem = 0;
const aiAdjusted = new Map();   // id -> { price, d, su } (d/su em unidades/dia; -1 = tabela)
function showAdmSub(name) {
	admSub = name;
	root().querySelectorAll('[data-adm]').forEach(b => b.classList.toggle('on', b.dataset.adm === name));
	$('.mw-adm').hidden = name !== 'ajustes';
	$('.mw-admitems').hidden = name !== 'itens';
	if (name === 'itens') { refreshAiList().then(() => loadCatalog()).then(drawAiResults); }
}
/** Badges com os valores ajustados de um item. */
function aiBadges(id) {
	const a = aiAdjusted.get(id);
	const box = el('div', 'mw-badges');
	if (!a) return box;
	if (a.price > 0) box.append(el('span', 'mw-badge price', `Preço ${fmt(a.price)} z`));
	if (a.d >= 0) box.append(el('span', 'mw-badge dem', `${fmt(a.d)} compradores/dia`));
	if (a.su >= 0) box.append(el('span', 'mw-badge sup', `${fmt(a.su)} vendedores/dia`));
	if (a.extra) box.append(el('span', 'mw-badge extra', 'nas lojas fake'));
	return box;
}
function aiRow(id, withAdjTag) {
	const row = el('div', `mw-ai-row${aiItem === id ? ' sel' : ''}`);
	const main = el('div', 'mw-ai-main');
	main.append(el('span', 'mw-name', baseName(id)));
	const badges = aiBadges(id);
	if (withAdjTag && aiAdjusted.has(id)) badges.prepend(el('span', 'mw-badge adj', 'ajustado'));
	badges.append(el('span', 'mw-badge id', `#${id}`));
	main.append(badges);
	row.append(iconBox(id), main);
	ItemTooltip.attach(main.firstChild, id);
	row.addEventListener('contextmenu', e => itemInfo(id, e));
	row.addEventListener('click', () => openAiItem(id));
	return row;
}
function drawAiResults() {
	const box = $('.mw-ai-results');
	if (!box) return;
	box.textContent = '';
	const t = terms($('.mw-ai-search')?.value);
	if (!t.length) { box.append(el('div', 'mw-empty', 'Digite parte do nome do item.')); return; }
	if (!catalog) { box.append(el('div', 'mw-empty', 'Carregando o catálogo...')); return; }
	const onlyNew = $('.mw-ai-onlynew')?.checked;
	const hits = catalog.filter(c => matches(baseName(c.id), t) && !(onlyNew && aiAdjusted.has(c.id))).slice(0, 40);
	if (!hits.length) { box.append(el('div', 'mw-empty', onlyNew ? 'Nenhum item NÃO ajustado com esse nome.' : 'Nenhum item do mercado com esse nome.')); return; }
	for (const c of hits) box.append(aiRow(c.id, true));
}
function drawAiList() {
	const box = $('.mw-ai-list');
	if (!box) return;
	box.textContent = '';
	const t = terms($('.mw-ai-listsearch')?.value);
	const ids = [...aiAdjusted.keys()].filter(id => matches(baseName(id), t)).sort((a, b) => nomeCmp(baseName(a), baseName(b)));
	$('.mw-ai-count').textContent = aiAdjusted.size ? `(${fmt(aiAdjusted.size)})` : '';
	if (!aiAdjusted.size) { box.append(el('div', 'mw-empty', 'Nenhum item ajustado ainda.')); return; }
	if (!ids.length) { box.append(el('div', 'mw-empty', 'Nenhum ajustado com esse nome.')); return; }
	for (const id of ids) box.append(aiRow(id, false));
}
async function refreshAiList() {
	try {
		const p = (await request('adminitens')).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida.');
		aiAdjusted.clear();
		for (const r of (p[1] || '').split(';').filter(Boolean)) {
			const [id, price, d, su, extra] = r.split(',').map(Number);
			aiAdjusted.set(id, { price, d: d >= 0 ? d / 100 : -1, su: su >= 0 ? su / 100 : -1, extra: extra === 1 });
		}
		drawAiList();
		drawAiResults();
	} catch (e) { message(e.message, 'error'); }
}
async function openAiItem(id) {
	aiItem = id;
	root().querySelectorAll('.mw-ai-row').forEach(r => r.classList.remove('sel'));
	try {
		const p = (await request(`adminitem ${id}`)).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida.');
		// ok|id|preço atual|referência|ajustado?|preço Admin|compradores/dia|vendedores/dia|loja fake|comp. cru×100|vend. cru×100|extra|nos temas
		$('.mw-ai-edit').hidden = false;
		$('.mw-ai-form .mw-sf-empty').hidden = true;
		$('.mw-ai-icon').textContent = '';
		$('.mw-ai-icon').append(iconBox(id));
		$('.mw-ai-name').textContent = baseName(id);
		const info = $('.mw-ai-info');
		info.textContent = '';
		const line = (k, v) => info.append(el('span', '', k), el('b', '', v));
		line('Preço de mercado agora', `${fmt(+p[2])} z`);
		line('Referência da tabela', `${fmt(+p[3])} z`);
		line('Compradores por dia', `~${fmt(+p[6])}`);
		line('Vendedores por dia', `~${fmt(+p[7])}`);
		line('Lojas fake vendem', p[12] === '1' ? 'sim (tema)' : p[11] === '1' ? 'sim (item extra)' : 'não (só anúncios/ordens)');
		const ex = $('.mw-ai-extra');
		ex.checked = p[11] === '1';
		ex.disabled = p[12] === '1';
		ex.parentNode.setAttribute('aria-disabled', ex.disabled ? 'true' : 'false');
		ex.parentNode.title = p[12] === '1' ? 'Esse item já é vendido pelas lojas dos temas.' : 'Põe o item no tema "itens extras" das lojas fake (vale quando as lojas reabrirem).';
		// o formulário vem com o que já está ajustado (vazio = tabela)
		$('.mw-ai-price').value = +p[5] > 0 ? p[5] : '';
		$('.mw-ai-price').placeholder = `${fmt(+p[3])} (tabela)`;
		$('.mw-ai-dem').value = +p[9] >= 0 ? String(+p[9] / 100) : '';
		$('.mw-ai-dem').placeholder = `tabela (~${fmt(+p[6])})`;
		$('.mw-ai-sup').value = +p[10] >= 0 ? String(+p[10] / 100) : '';
		$('.mw-ai-sup').placeholder = `tabela (~${fmt(+p[7])})`;
		$('.mw-ai-del').disabled = p[4] !== '1';
		drawAiList();
		drawAiResults();
	} catch (e) { message(e.message, 'error'); }
}
async function setAiExtra(on) {
	if (!aiItem) return;
	try {
		const r = (await request(`admincustom ${aiItem} ${on ? 1 : 0}`)).split('|');
		message(r.slice(1).join('|'), r[0] === 'ok' ? 'ok' : 'error');
	} catch (e) { message(e.message, 'error'); }
	await refreshAiList();
	openAiItem(aiItem);
}
async function saveAiItem(remove) {
	if (!aiItem) return;
	const num = sel => { const v = ($(sel).value || '').trim(); return v === '' ? -1 : Math.max(0, Math.floor(+v)); };
	const line = remove ? `adminitemset ${aiItem} -1 -1 -1` : `adminitemset ${aiItem} ${num('.mw-ai-price')} ${num('.mw-ai-dem')} ${num('.mw-ai-sup')}`;
	try {
		const r = (await request(line)).split('|');
		message(r.slice(1).join('|'), r[0] === 'ok' ? 'ok' : 'error');
	} catch (e) { message(e.message, 'error'); }
	priceCache.delete(aiItem);
	await refreshAiList();
	openAiItem(aiItem);
}

// divisória entre o resultado da busca e a lista de itens ajustados
function initAiSplit() {
	const res = $('.mw-ai-results');
	res.style.height = `${position.aiRes}px`;
	$('.mw-ai-split').addEventListener('mousedown', event => {
		event.preventDefault();
		event.stopImmediatePropagation();
		const host = MercadoWindow._host;
		const scale = (host.getBoundingClientRect().width / host.offsetWidth) || 1;
		const left = $('.mw-ai-left');
		const sy = event.clientY, sh = res.offsetHeight;
		const max = Math.max(80, (left?.offsetHeight || 500) - 120);
		const move = ev => {
			const nh = Math.round(Math.min(max, Math.max(60, sh + (ev.clientY - sy) / scale)));
			res.style.height = `${nh}px`;
			position.aiRes = nh;
		};
		const up = () => {
			document.removeEventListener('mousemove', move, true);
			document.removeEventListener('mouseup', up, true);
			position.save?.();
		};
		document.addEventListener('mousemove', move, true);
		document.addEventListener('mouseup', up, true);
	});
}

function initAdminItems() {
	initAiSplit();
	root().querySelectorAll('[data-adm]').forEach(b => b.addEventListener('click', () => showAdmSub(b.dataset.adm)));
	let t = 0;
	$('.mw-ai-search').addEventListener('input', () => { clearTimeout(t); t = setTimeout(drawAiResults, 200); });
	$('.mw-ai-onlynew').addEventListener('change', drawAiResults);
	$('.mw-ai-listsearch').addEventListener('input', drawAiList);
	$('.mw-ai-save').addEventListener('click', () => saveAiItem(false));
	$('.mw-ai-del').addEventListener('click', () => saveAiItem(true));
	$('.mw-ai-extra').addEventListener('change', e => setAiExtra(e.target.checked));
	for (const s of ['.mw-ai-search', '.mw-ai-listsearch', '.mw-ai-price', '.mw-ai-dem', '.mw-ai-sup']) $(s).addEventListener('keydown', e => e.stopPropagation());
}

// ---------------------------------------------------------------------------
// Componente
// ---------------------------------------------------------------------------
function showTab(name) {
	tab = name;
	root().querySelectorAll('.mw-nav[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
	root().querySelectorAll('.mw-page').forEach(p => { p.hidden = p.dataset.page !== name; });
	ItemTooltip.hide();
	if (name === 'armazem') refreshWh();
	else if (name === 'vender') { refreshOrdens().then(refreshSell).then(drawOrdens).then(kafraPaginas); }
	else if (name === 'gerenciar') refreshSaldo();
	else if (name === 'admin') refreshAdmin();
	else { refreshLista(); if (detail) refreshOffersVivo().then(vivoAgenda); }   // #876: voltou ao detalhe aberto
	if (name === 'vender') setTimeout(applySplit, 0);
	if (name !== 'gerenciar' && name !== 'comprar') refreshSaldo();
}

MercadoWindow.setTransport = fn => { ask = fn; };
/** #209: a fila de pedidos da janela, usada pelo MarketPrices (preço base para ordenar). */
MercadoWindow.marketRequest = (line, timeout) => request(line, timeout);

// "Informação do Mercado" no tooltip de item do jogo inteiro (ItemTooltip):
// pergunta ao servidor pela mesma fila de pedidos da janela.
ItemTooltip.setMarket(async id => {
	if (!ask) return null;
	const p = (await request(`info ${id}`, 10000)).split('|');
	if (p[0] !== 'ok') return null;
	MarketPrices.set(id, +p[2]);   // #209
	return { P: +p[2], min: +p[3], stock: +p[4], idx: +p[5], npc: +p[6], dem: +p[7], mvp: p[8] === '1' };
});

/** `@@event mercado abrir` abre a janela (o `loja` fica com o MercadoStreet). */
MercadoWindow.serverEvent = function (text) {
	const op = String(text || '').trim().split(/\s+/)[0];
	if (op === 'abrir') this.open();
	else if (op === 'venda') {   // #777: um anúncio vendeu / uma ordem encheu (S_Avisos)
		MercadoAvisos.venda(String(text).trim().slice(6));
		if (this.__active && tab === 'gerenciar') refreshSaldo();
		// #876: ordem atendida / anúncio vendido com as ofertas de um item abertas: atualiza sem mexer embaixo do mouse
		if (this.__active && tab === 'comprar' && detail) setTimeout(refreshOffersVivo, 300);
	}
};

/** #777: clique no aviso de venda: Gerenciar → Histórico, com o que chegou desde `desde` (unix) em verde. */
MercadoWindow.verHistorico = function (desde) {
	novoDesde = desde || 0;
	sub = 'hist';
	tab = 'gerenciar';
	this.open();
};
MercadoAvisos.setAbrir(desde => MercadoWindow.verHistorico(desde));

/** Mochila -> chamado pelo InventoryCommon.onDrop com um item do Armazém. */
MercadoWindow.dropToInventory = function (item) {
	askCount(item.count || 1, n => take(item.index, n, wh.find(w => w.key === String(item.index))));
};

MercadoWindow.open = function () {
	keepOpen = true;
	if (!this.__active) this.append();
	showTab(tab);
};
MercadoWindow.close = function () { keepOpen = false; novoDesde = 0; this.remove(); };
MercadoWindow.toggle = function () { if (this.__active) this.close(); else this.open(); };

MercadoWindow.init = function () {
	this._host.style.left = `${position.x}px`;
	this._host.style.top = `${position.y}px`;
	this.draggable('.mw-titlebar');
	$('.mw-close').addEventListener('click', () => this.close());
	root().querySelectorAll('.mw-nav[data-tab]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
	for (const c of ['.mw-do-price', '.mw-do-qty', '.mw-sf-price', '.mw-sf-qty']) UiTheme.numMask($(c), { min: 1 });
	$('.mw-do-price')?.addEventListener('input', drawOrderHint);
	$('.mw-do-qty')?.addEventListener('input', drawOrderHint);
	$('.mw-refresh').addEventListener('click', () => refreshLista());
	$('.mw-whrefresh').addEventListener('click', () => refreshWh());
	$('.mw-back').addEventListener('click', closeDetail);
	$('.mw-rows').addEventListener('scroll', maisLinhas, { passive: true });
	$('.mw-sort').addEventListener('change', () => { page = 0; marcaOrdem(); drawRows(); });
	// clicar na coluna ordena por ela; clicar de novo inverte (a lista suspensa acompanha)
	root().querySelectorAll('.mw-head [data-ord]').forEach(c => c.addEventListener('click', () => {
		const [a, b] = c.dataset.ord.split(',');
		const sel = $('.mw-sort');
		sel.value = sel.value === a ? b : a;
		page = 0; marcaOrdem(); drawRows();
	}));
	marcaOrdem();
	$('.mw-onlyref').addEventListener('change', () => { page = 0; drawRows(); });
	$('.mw-showall').addEventListener('change', async () => { page = 0; if ($('.mw-showall').checked) await loadCatalog(); drawCats(); drawRows(); });
	$('.mw-zall').addEventListener('click', () => { if (meus.saldo > 0) manage(`zsac ${meus.saldo}`); else message('O saldo do Mercado está vazio.', 'warn'); });
	$('.mw-zdepall').addEventListener('click', () => { if (meus.zeny > 0) manage(`zdep ${meus.zeny}`); else message('Você não tem Zeny na mochila.', 'warn'); });
	initResize();
	initAdmin();
	initAdminItems();
	let typing = 0;
	let catTyping = 0;
	$('.mw-search').addEventListener('input', () => {
		clearTimeout(typing);
		typing = setTimeout(() => { page = 0; drawRows(); }, 150);
	});
	$('.mw-whsearch').addEventListener('input', () => drawWh());
	ItemGrid.controls('wh', $('.mw-whtools'), { sort: true });   // #164
	ItemGrid.controls('sell', $('.mw-selltools'), { sort: true });
	// Vender / Gerenciar
	$('.mw-src').addEventListener('change', e => {
		if (loteRun) { e.target.value = sellSrc; return; }
		sellSrc = e.target.value;
		clearPicks(); selectSell(null);
		if (sellSrc[0] === 'k' && pickMode) setPickMode(false);
		$('.mw-pick-toggle').style.display = sellSrc[0] === 'k' ? 'none' : '';   // #751: da Kafra, um item por vez (o lote vem depois)
		sellItems = []; drawSellGrid();
		refreshSell().then(drawOrdens);   // "Você tem" e "Só o que eu tenho" seguem a origem
	});
	// Vender em lote (#527-#529)
	$('.mw-pick-toggle').addEventListener('click', () => { if (!loteRun) setPickMode(!pickMode); });
	const pickAll = test => { if (loteRun) return; for (const s of sellItems) if (test(s)) setPick(s, true); afterPickChange(); };
	$('.mw-pick-vis').addEventListener('click', () => { const vis = new Set(pickView); pickAll(s => vis.has(s.key)); });
	$('.mw-pick-same').addEventListener('click', () => {
		const sigs = new Set(picks.values());
		if (!sigs.size) { message('Marque um item primeiro.', 'warn'); return; }
		pickAll(s => sigs.has(sigOf(s.item)));
	});
	$('.mw-pick-id').addEventListener('click', () => {
		const ids = new Set(pickedItems().map(s => s.item.ITID));
		if (!ids.size) { message('Marque um item primeiro.', 'warn'); return; }
		pickAll(s => ids.has(s.item.ITID));
	});
	$('.mw-pick-none').addEventListener('click', () => { if (loteRun) return; clearPicks(); afterPickChange(); });
	$('.mw-lote-mode').addEventListener('change', applyRule);
	$('.mw-lote-pct').addEventListener('input', applyRule);
	const loteGo = confirmButton(loteLabel, () => `Anunciar ${fmt(loteSum.n)} por ${fmt(loteSum.total)} z?`, runLote);
	loteGo.classList.add('mw-lote-go');
	$('.mw-lote-go').replaceWith(loteGo);
	$('.mw-lote-stop').addEventListener('click', () => { if (loteRun) loteRun.stop = true; });
	$('.mw-sellsearch').addEventListener('input', () => drawSellGrid());
	$('.mw-ordsearch').addEventListener('input', () => drawOrdens());
	$('.mw-ordmine').addEventListener('change', () => drawOrdens());
	$('.mw-sf-qty').addEventListener('input', updateTotal);
	$('.mw-sf-price').addEventListener('input', updateTotal);
	// #530: 1 clique com preço normal; abaixo de 70% do mercado pede o 2º clique
	const go = confirmButton('Anunciar', () => {
		const q = sellQuantity();
		return `Abaixo do mercado: anunciar por ${fmt(q * Math.floor(+$('.mw-sf-price').value || 0))} z?`;
	}, anunciar, 'mw-btn buy', lowPrice);
	go.classList.add('mw-sf-go');
	$('.mw-sf-go').replaceWith(go);
	for (const s of ['.mw-sf-price', '.mw-sf-qty']) $(s).addEventListener('keydown', e => { if (e.key === 'Enter' && !go.disabled) go.click(); });
	$('.mw-zdep').addEventListener('click', () => moveZeny(true));
	$('.mw-zsac').addEventListener('click', () => moveZeny(false));
	$('.mw-mrefresh').addEventListener('click', () => refreshSaldo());
	root().querySelectorAll('.mw-sub[data-sub]').forEach(b => b.addEventListener('click', () => { sub = b.dataset.sub; if (sub !== 'ordens') fechaOrdSel(); drawMeus(); }));
	$('.mw-do-go').addEventListener('click', createOrder);
	// #875: Comprar agora — 2º clique confirma com o total previsto (o servidor confere de novo)
	{
		const b = $('.mw-do-now');
		let armed = 0;
		const solta = () => { if (armed) clearTimeout(armed); armed = 0; b.classList.remove('confirm'); drawOrderHint(); };
		b.addEventListener('click', () => {
			const v = b._v;
			if (!v?.q || busy) return;
			if (!armed) {
				armed = setTimeout(solta, 3500);
				b.classList.add('confirm');
				b.textContent = `${fmt(v.q)} por ${fmt(v.total)} z?`;
				return;
			}
			solta();
			comprarAgora();
		});
		for (const s of ['.mw-do-qty', '.mw-do-price']) $(s).addEventListener('input', () => { if (armed) solta(); });
	}
	// #876: ⟳ e "N novas · Mostrar" refazem a lista inteira (o mouse está no cabeçalho, não nas linhas)
	$('.mw-orefresh').addEventListener('click', () => refreshOffers());
	$('.mw-onew').addEventListener('click', () => refreshOffers());
	// trava mudou na mochila -> a aba Vender se refaz (travados somem)
	ItemMarks.onChange(() => { if (this.__active && tab === 'vender') { refreshSell(); drawOrdens(); } });
	// o jogo não pode ler as teclas digitadas na busca
	root().querySelectorAll('input').forEach(i => i.addEventListener('keydown', e => e.stopPropagation()));
	const grid = $('.mw-whgrid');
	grid.addEventListener('dragover', e => { e.preventDefault(); grid.classList.add('dropping'); });
	grid.addEventListener('dragleave', () => grid.classList.remove('dropping'));
	grid.addEventListener('drop', onGridDrop);
};

MercadoWindow.onAppend = function () {
	hookInventory();
	if (detail) closeDetail();
	applySize(position.w, position.h);
	clearInterval(lojasTimer);
	lojasTimer = setInterval(drawLojas, 15000);
};

MercadoWindow.onKeyDown = function (event) {
	if (event.key === 'Escape') { this.close(); return false; }
	return true;
};

MercadoWindow.onRemove = function () {
	ItemTooltip.hide();
	clearInterval(lojasTimer);
	vivoPara();   // #876
	position.x = this._host.offsetLeft;
	position.y = this._host.offsetTop;
	position.save?.();
};

/**
 * Mochila -> Armazém pelo atalho nativo de transferir (Alt+clique direito no
 * item; o mod quick-move transforma Ctrl+clique nele). Chamado no começo do
 * transferItemToOtherUI do InventoryCommon: só age com a aba Armazém aberta e
 * a Kafra fechada (com a Kafra aberta, o item continua indo para ela).
 */
MercadoWindow.depositFromInventory = function (item) {
	if (!this.__active || tab !== 'armazem' || !item) return false;
	const storage = UIManager.getComponent('Storage');
	if (storage?._host?.isConnected && storage._host.style.display !== 'none') return false;
	deposit(item.index, item.count || 1);
	return true;
};

globalThis.__mercadoWindow = MercadoWindow;


// ---------------------------------------------------------------------------
// Botão flutuante da HUD: à esquerda do Affix Workshop (299px), que fica à
// esquerda das Caçadas (247px), do Bounty (195px) e do Cash Shop (145px).
// ---------------------------------------------------------------------------
const iconCss = `:host{--ui-mod:#c9a35a;right:351px;top:17px;width:48px;height:48px;z-index:60}
#MercadoIcon{position:relative;width:48px;height:48px}
#MercadoIcon button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}
#MercadoIcon svg{width:30px;height:30px;pointer-events:none;filter:drop-shadow(0 1px 1px #000)}`;
const ICON_SVG = '<svg viewBox="0 0 32 32" aria-hidden="true">'
	+ '<path d="M4 12h24l-2 15H6z" fill="none" style="stroke:var(--ui-gold)" stroke-width="2.2" stroke-linejoin="round"/>'
	+ '<path d="M10 12V9a6 6 0 0 1 12 0v3" fill="none" style="stroke:var(--ui-gold)" stroke-width="2.2"/>'
	+ '<circle cx="16" cy="19.5" r="3.4" fill="none" stroke="currentColor" stroke-width="1.8"/>'
	+ '<path d="M16 17.6v3.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'
	+ '</svg>';
const MercadoIcon = new GUIComponent('MercadoIcon', iconCss);
MercadoIcon.render = () => `<div id="MercadoIcon"><button class="ui-hudbtn" title="Mercado Central">${ICON_SVG}</button></div>`;
MercadoIcon.needFocus = false;
MercadoIcon.mouseMode = GUIComponent.MouseMode.CROSS;
MercadoIcon.init = function () {
	const button = this.getRoot().querySelector('button');
	button.addEventListener('mousedown', event => event.stopImmediatePropagation());
	button.addEventListener('click', () => MercadoWindow.toggle());
};
// O ícone volta a cada mapa pronto; reabre a janela se o jogador a deixou aberta.
MercadoIcon.onAppend = function () {
	if (keepOpen && !MercadoWindow.__active) MercadoWindow.open();
	pedeResumo();
};
// #777: ao entrar com um personagem, uma vez, o resumo do que vendeu com a conta fora (o servidor apaga ao responder).
// Espera o mapa assentar: pedido feito durante o warp se perde.
let resumoDe = '';
function pedeResumo() {
	const quem = `${Session.AID || 0}:${Session.GID || 0}`;
	if (!ask || quem === resumoDe || quem === '0:0') return;
	resumoDe = quem;
	setTimeout(() => request('fora', 15000).then(MercadoAvisos.fora).catch(() => { resumoDe = ''; }), 3000);
}

export default UIManager.addComponent(MercadoWindow);
export const mercadoIcon = UIManager.addComponent(MercadoIcon);

// Abrir/fechar o Mercado (#571): era Alt+X fixo no código; agora é do hub, com Alt+X de padrão e trocável na tela Atalhos.
Hotkeys.register({
	id: 'mercado.open', label: 'Abrir o Mercado Central', module: 'Mercado', group: 'itens',
	default: { code: 'KeyX', alt: true }, icon: mercadoIcon,
	when: () => Boolean(ask),   // sem ponte = ainda fora do jogo
	run: () => MercadoWindow.toggle(),
});
