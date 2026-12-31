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
import ItemGuard from 'UI/Components/ItemGuard/ItemGuard.js';   // #1282: carta equipada
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import DragLote from 'UI/Components/UiTheme/DragLote.js';
import SteadyList from 'UI/Components/UiTheme/SteadyList.js';   // #1628: lista que não se mexe embaixo do mouse
import { compareNames } from 'UI/Components/UiTheme/NameSort.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';   // #1016: bordas e cantos   // máscara de milhar nos campos de preço
import MercadoItem from './MercadoItem.js';
import MercadoApi, { asClientItem, saleLock } from './MercadoApi.js';
import MercadoOfertas, { iconBox, dur, botaoConfirma } from './MercadoOfertas.js';
import { sellCount, sellStackable, suggestPrice, precoBaixo, valorDe } from './MercadoVendaForm.js';   // #1020: regras da venda
import { dicaOrdem, PCTS } from './MercadoOrdemForm.js';   // #1020: regras da ordem de compra
import MercadoRapido from './MercadoRapido.js';   // #1021: janela Mercado do item (registra-se sozinha)   // #1019: lista viva de anúncios   // #1019: fila, transporte e leitores compartilhados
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
// Tamanho (WinResize, #1016): `w`/`bh` = largura e altura da janela (0 = padrão do CSS: 900 x título + 560).
// O padrão é também o mínimo. `h` antigo era a altura só do corpo: vira `bh` no primeiro onAppend.
// `ord` = fração da altura que as ordens de compra ocupam na aba Vender (acompanha a janela quando ela cresce).
const SIZE = { w: 900, h: 560 };
const MIN = { w: SIZE.w, h: SIZE.h };   // h ganha a altura do título no onAppend
let resizer = null;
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
let keepOpen = false;
let tab = 'comprar';
let lista = [];            // [{ id, min, qty, offers, rmin, rmax, cat, var }]
let cat = 0;
let page = 0;   // 0 = voltar ao topo no próximo drawRows (filtro mudou); a lista mostra `limite` itens
let limite = PER_PAGE, listaAtual = [];
let detail = 0;            // item aberto no detalhe (0 = lista); sobrevive ao teleporte, só fechar a janela o esquece (#1368)
let detalheAbrindo = 0;    // detalhe ainda carregando: um teleporte no meio perde a resposta, e a volta pede de novo
let detalheDe = 0;         // personagem que abriu o detalhe (os "seus" anúncios e negócios são de cada um)
let ofertasLista = null;   // #1019: MercadoOfertas do detalhe (criada no init)
const vivoCond = () => MercadoWindow.__active && !!detail && tab === 'comprar';
let wh = [];               // [{ key, item }]
let whMax = 0;
let busy = false;

const root = () => MercadoWindow.getRoot();
const $ = s => root()?.querySelector(s);
const fmt = n => Number(n || 0).toLocaleString('pt-BR');
// #757: ordenar por nome com um Collator reaproveitado (DESEMPENHO.md), não localeCompare a cada comparação
const nomeCmp = compareNames;   // #1662: ordem natural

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


// #1019: a fila é a do MercadoApi (uma só para todas as janelas do Mercado)
const request = (line, timeout) => MercadoApi.request(line, timeout);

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
		if (albumFiltro()) await lerAlbum();   // #1369: comprou, guardou ou sacou: o que falta mudou
		drawCats();
		drawRows();
	} catch (e) { message(e.message, 'error'); }
}

// "Sem oferta": o catálogo inteiro do mercado (~22 mil itens, base + mods) vem
// UMA vez por sessão como ids + categoria (`catids`, ~90 KB); a busca roda aqui,
// com os nomes do client (os que o jogador vê, que às vezes diferem do item_db
// do servidor). O preço só é pedido para os itens da página (`precos`).
let catalog = null;          // [{ id, cat }]
let catalogLoading = null, catalogErr = false;   // #1193: a falha tem saída no lugar do "Carregando o catálogo..."
const priceCache = new Map();  // id -> preço de mercado
async function loadCatalog() {
	if (catalog) return;
	if (!catalogLoading) {
		catalogLoading = (async () => {
			catalogErr = false;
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
			// #1072: no fim, os itens criados no Editor de itens que estão à venda ("id:categoria:subcategoria,...")
			for (const r of (p[4] || '').split(',').filter(Boolean)) {
				const [cid, c, s] = r.split(':').map(Number);
				if (cid && DB.getItemInfo(cid)) out.push({ id: cid, cat: c, sub: s || 0, criado: true });
			}
			catalog = out;
			message(`${fmt(out.length)} itens no catálogo do mercado.`);
		})().catch(e => { catalogLoading = null; catalogErr = true; message(e.message, 'error'); });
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
 * Preço de mercado dos itens "sem oferta". Dois caminhos, uma fila só (`pricePend`):
 * - linhas na tela (`fetchPrices`): pede depois que a busca para de mudar (400 ms);
 * - ordem por preço (`esperaPrecos`, #1276): lê antes os preços de todos os itens filtrados e só então desenha.
 *   Sem isso, item sem preço ia para o fim da lista e "Sem oferta" parecia não trazer nada.
 * Lote de 400 pela ponte por pacote (o que o NPC aceita), 20 pelo chat. Um id que falhou só é pedido de novo
 * depois de 10 s (#1192): antes, uma falha redesenhava a lista, que pedia de novo, num laço de "no answer".
 */
let priceAsking = false;
let priceTimer = 0;
const priceFailedAt = new Map();   // id -> quando falhou
const pricePend = new Set();
let ordemEspera = 0;               // quantos preços a ordenação está esperando (0 = nenhuma espera)
let ordemFalhou = 0;               // quando a leitura para ordenar falhou: por 30 s a lista sai sem esperar
const loteGrande = () => (globalThis.__ponte?.limit?.('mercado') ?? 0) > 4000;
function fetchPrices(ids) {
	for (const id of ids) pricePend.add(id);
	clearTimeout(priceTimer);
	priceTimer = setTimeout(doFetchPrices, 400);
}
async function doFetchPrices() {
	if (priceAsking) return;   // quem está lendo leva também o que entrou na fila agora
	priceAsking = true;
	while (pricePend.size) {
		const chunk = [], max = loteGrande() ? 400 : 20, now = Date.now();
		for (const id of pricePend) {
			if (chunk.length >= max) break;
			pricePend.delete(id);
			if (!priceCache.has(id) && !(now - (priceFailedAt.get(id) || 0) < 10000)) chunk.push(id);
		}
		if (!chunk.length) continue;
		try {
			const p = (await request(`precos ${chunk.join(',')}`, 20000)).split('|');
			if (p[0] !== 'ok') throw Error('');
			for (const r of (p[1] || '').split(';').filter(Boolean)) {
				const [id, price] = r.split(',').map(Number);
				priceCache.set(id, price);
				MarketPrices.set(id, price);   // #209: as outras grades ordenam por ele
			}
			for (const id of chunk) if (!priceCache.has(id)) priceCache.set(id, 0);
			precosChegaram(chunk);
			drawEspera();
		} catch (e) {
			for (const id of chunk) priceFailedAt.set(id, Date.now());   // sem preço: fica "…"
			if (ordemEspera) {
				pricePend.clear();
				ordemFalhou = Date.now();
				message('O servidor não respondeu todos os preços: os itens com "…" ficam no fim da lista.', 'warn');
			}
		}
	}
	priceAsking = false;
	if (ordemEspera) drawRows();   // tudo lido (ou falhou): desenha já na ordem certa
}

/** Ordenando por preço com itens "sem oferta" ainda sem preço: mostra o skeleton, lê os preços e devolve true. */
function esperaPrecos(box, all) {
	if (ordemEspera) pricePend.clear();   // o filtro mudou no meio da leitura: larga o resto
	ordemEspera = 0;
	// só numa lista nova (page 0): com a lista já na tela, atualizar não troca as linhas por skeleton
	if (page !== 0 || !/^preco/.test($('.mw-sort')?.value || 'preco') || !loteGrande() || Date.now() - ordemFalhou < 30000) return false;
	const falta = all.filter(x => x.none && !priceCache.has(x.id));
	if (!falta.length) return false;
	ordemEspera = falta.length;
	listaAtual = [];
	semOfertaEl.clear();
	box.textContent = '';
	for (let n = Math.min(all.length, Math.ceil((box.clientHeight || 400) / 40)); n > 0; n--) {
		const row = el('div', 'mw-row mw-skrow');
		row.append(el('div', 'ui-sk mw-skicon'), ...[55, 80, 60, 40].map(w => {
			const b = el('div', 'ui-sk mw-skbar');
			b.style.width = `${w}%`;
			return b;
		}));
		box.append(row);
	}
	box.scrollTop = 0;
	drawEspera();
	clearTimeout(priceTimer);
	pricePend.clear();   // o que era de outro filtro não atrasa este
	for (const x of falta) pricePend.add(x.id);
	doFetchPrices();
	return true;
}
function drawEspera() {
	const s = ordemEspera && $('.mw-pageinfo');
	if (s) s.textContent = `Lendo os preços para ordenar… ${fmt(Math.max(0, ordemEspera - pricePend.size))} de ${fmt(ordemEspera)}`;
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

// ---------------------------------------------------------------- #1369: filtro do Álbum (só na categoria Cartas e nas subcategorias)
// Os dados são do Álbum (AlbumWindow.colecao). Cópias da mochila e do Armazém do Mercado contam como suas: a compra cai no Armazém,
// e sem isso a carta recém-comprada continuaria na lista.
const CARTAS = 5;
const album = () => UIManager.getComponent('AlbumWindow')?.colecao;
const albumFiltro = () => (cat === CARTAS ? $('.mw-album')?.value || '' : '');
let albumPronto = false, albumErr = false, albumLendo = null, albumOuve = false;
const whTem = new Map();   // carta -> cópias no Armazém
function contaWh() {
	whTem.clear();
	for (const w of wh) if (w.item?.ITID) whTem.set(w.item.ITID, (whTem.get(w.item.ITID) || 0) + (w.item.count || 1));
}
const cartaFalta = id => album()?.falta(id, whTem.get(id) || 0) || null;
/** A carta passa no filtro? Também devolve o texto da linha. */
function albumLinha(id, modo) {
	const f = cartaFalta(id);
	if (!f) return '';
	if (modo === 'falta') {
		if (!f.falta) return '';
		const meu = [f.bag ? `${f.bag} na mochila` : '', whTem.get(id) ? `${whTem.get(id)} no Armazém` : ''].filter(Boolean).join(', ');
		return `Falta${f.falta > 1 ? 'm' : ''} ${f.falta} · Álbum ${f.have} de ${f.need}${meu ? `, ${meu}` : ''}`;
	}
	const k = [...f.combos].sort((a, b) => a.cartas - b.cartas);   // o combo mais perto de fechar primeiro
	if (!k.length) return '';
	return `${k[0].cartas > 1 ? `Faltam ${k[0].cartas} cartas` : 'Só falta esta'}${k[0].falta > 1 ? ` (${k[0].falta} cópias)` : ''} · ${k[0].name}${k.length > 1 ? ` · +${k.length - 1} combo${k.length > 2 ? 's' : ''}` : ''}`;
}
/** Lê o Álbum e o Armazém (juntos) e redesenha. Falhou: a lista diz e deixa tentar de novo. */
function lerAlbum() {
	if (albumLendo) return albumLendo;
	const c = album();
	if (c && !albumOuve) {
		albumOuve = true;
		c.onChange(() => { if (MercadoWindow.__active && tab === 'comprar' && !detail && albumFiltro() && albumPronto) drawRows(); });
	}
	albumLendo = Promise.all([c ? c.carrega() : false, refreshWh(true)])
		.then(([ok]) => { albumPronto = !!ok; albumErr = !ok; }, () => { albumErr = true; })
		.finally(() => { albumLendo = null; if (albumFiltro()) drawRows(); });
	return albumLendo;
}

function filtered() {
	const t = terms($('.mw-search')?.value);
	const modo = albumFiltro();
	const onlyRef = cat !== CARTAS && $('.mw-onlyref')?.checked;   // #1369: carta não tem refino, e na vaga dele está o filtro do Álbum
	// #1276: "Sem oferta" é filtro: só o que ninguém está vendendo. Nos favoritos, sem o filtro, entram os dois.
	const soSem = $('.mw-showall')?.checked;
	let base = soSem ? [] : lista;
	if (catalog && (soSem || cat === -1)) {
		const have = new Set(lista.map(x => x.id));
		const extra = [];
		for (const c of catalog) {
			if (have.has(c.id) || onlyRef || !inCat(c)) continue;
			if (!matches(baseName(c.id), t) || (modo && !albumLinha(c.id, modo))) continue;
			const P = priceCache.get(c.id);
			extra.push({ id: c.id, min: P === undefined ? NaN : P, qty: 0, offers: 0, rmin: 0, rmax: 0, cat: c.cat, sub: c.sub, var: 0, none: true });
		}
		base = base.concat(extra);
	}
	let out = base.filter(x => inCat(x) && (!onlyRef || x.rmax > 0) && (x.none || (matches(baseName(x.id), t) && (!modo || albumLinha(x.id, modo)))));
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
	$('.mw-listarea').classList.toggle('cartas', cat === CARTAS);   // #1369
	box.textContent = '';
	const all = $('.mw-showall')?.checked && catalog;
	const inLista = new Set(lista.map(x => x.id));
	const count = pred => (all ? catalog.filter(c => !inLista.has(c.id) && pred(c)) : lista.filter(pred)).length;   // com "Sem oferta", conta só os sem oferta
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
	if (albumFiltro() && !albumPronto) {   // #1369: sem o Álbum não dá para filtrar
		listaAtual = [];
		semOfertaEl.clear();
		$('.mw-pageinfo').textContent = '';
		const vazio = el('div', 'mw-empty', albumErr ? 'O Álbum não respondeu. Clique aqui para tentar de novo ↻' : 'Lendo o seu Álbum...');
		if (albumErr) { vazio.style.cursor = 'pointer'; vazio.addEventListener('click', () => { albumErr = false; drawRows(); }); }
		else lerAlbum();
		box.replaceChildren(vazio);
		return;
	}
	const all = filtered();
	if (esperaPrecos(box, all)) return;   // #1276: volta aqui quando os preços chegarem
	listaAtual = all;
	// filtro/ordem mudou (page = 0): volta ao topo com o primeiro lote; senão (preços chegaram, lista atualizou) mantém o que já rolou
	const topo = page === 0;
	if (topo) limite = PER_PAGE;
	page = 1;
	const rol = topo ? 0 : box.scrollTop;
	box.textContent = '';
	semOfertaEl.clear();
	if (!all.length && $('.mw-showall')?.checked && !catalog) {
		const vazio = el('div', 'mw-empty', catalogErr ? 'Sem resposta do servidor. Clique aqui para tentar de novo ↻' : 'Carregando o catálogo...');
		if (catalogErr) { vazio.style.cursor = 'pointer'; vazio.addEventListener('click', () => { catalogErr = false; drawRows(); refreshCatalog(); }); }
		box.append(vazio);
	} else if (!all.length) box.append(el('div', 'mw-empty', !lista.length ? 'Nenhuma loja aberta agora.' : !albumFiltro() ? 'Nada encontrado com esses filtros.'
		: $('.mw-showall')?.checked ? 'Nenhuma carta que falta está sem oferta com esses filtros.' : 'Nenhuma carta que falta está à venda agora. Marque "Sem oferta" para ver as outras e criar uma ordem de compra.'));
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
	const all = listaAtual, modo = albumFiltro();
	for (const x of all.slice(de, ate)) {
		const row = el('div', 'mw-row');
		const name = el('span', 'mw-name');
		name.append(favStar(x.id), document.createTextNode(baseName(x.id)));
		if (x.rmax > 0) name.append(el('small', '', x.rmin === x.rmax ? `+${x.rmax}` : `+${x.rmin}~+${x.rmax}`));
		name.append(el('em', '', `${x.offers} oferta${x.offers > 1 ? 's' : ''}`));
		if (x.none) name.querySelector('em').textContent = 'sem oferta · crie uma ordem';
		if (modo) name.append(el('em', 'mw-falta', albumLinha(x.id, modo)));   // #1369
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
	detail = detalheAbrindo = id;
	detalheDe = Session.GID;
	detailRef = null; detailMk = null;   // nada do item anterior na linha da ordem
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
	$('.mw-do-hint').textContent = '';
	refOf(id).then(r => {
		if (!r || detail !== id) return;
		const fair = Math.floor(r.P * 0.8);
		$('.mw-do-price').value = String(r.P || fair || 1);
		detailRef = r;
		drawOrderHint();
	});
	await ofertasLista.abrir(id);   // #875: o Comprar agora não conta com as ofertas do item anterior
	ofertasLista.agenda(vivoCond);
	// #722: embaixo das ofertas, o mercado do item (divisória arrastável, como as ordens em Vender)
	const det = await MercadoItem.painel($('.mw-detail'), id, {
		request, janela: $('#MercadoWindow'), altura: position.mk || 300, aba: abaMk, contexto: 'comprar',   // #1017
		salvaAltura: h => { position.mk = h; position.save?.(); },
	});
	if (detail !== id) return;
	detalheAbrindo = 0;
	if (det) { detailMk = det.m; drawOrderHint(); }
}


const refOf = (id, refino) => MercadoApi.refOf(id, refino);   // #1019

async function createOrder() {
	const q = Math.max(1, Math.floor(+$('.mw-do-qty').value || 1));
	const p = Math.max(1, Math.floor(+$('.mw-do-price').value || 0));
	if (!detail || !p) return;
	try {
		const r = (await request(`ordem ${detail} ${q} ${p}`)).split('|');
		message(r.slice(1).join('|'), r[0] === 'ok' ? 'ok' : 'error');
	} catch (e) { message(e.message, 'error'); }
	// #874: a ordem pode ter levado anúncios na hora. O clique foi no botão da linha de ordem, longe da lista: refaz inteira.
	await ofertasLista.recarregar();
	refreshLista(true);
	refreshSaldo();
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
	await ofertasLista.recarregar();   // mesmo motivo do createOrder: o mouse está na linha de ordem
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
		for (const f of PCTS) {
			const b = el('button', 'mw-sub', `${Math.round(f * 100)}%`);
			b.title = `${Math.round(f * 100)}% do preço de mercado`;
			b.addEventListener('click', () => { $('.mw-do-price').value = String(Math.round((detailRef?.P || 0) * f)); drawOrderHint(); });
			pcts.append(b);
		}
		hint.before(pcts);
	}
	hint.textContent = dicaOrdem({ ref: r, m, q, p, v: ofertasLista.varredura(q, p) });   // #1020: a mesma dica da janela Mercado do item
}

/**
 * #875: pinta na lista as ofertas que o "Comprar agora" levaria (a última pode ser parcial: "8 de 26") e mostra no botão
 * quanto vem. Só muda classe e um rótulo dentro da linha: nada muda de tamanho nem de lugar.
 */
function drawVarredura(q, p) {
	const v = p ? ofertasLista.varredura(q, p) : { q: 0, total: 0, linhas: new Map() };
	ofertasLista.marca(v);
	const b = $('.mw-do-now');
	if (!b) return;
	b.disabled = !v.q;
	b._v = v;
	if (!b.classList.contains('confirm')) b.textContent = v.q ? `Comprar agora (${fmt(v.q)})` : 'Comprar agora';
	b.title = v.q ? `Compra ${fmt(v.q)} un. dos anúncios mais baratos por ${fmt(v.total)} z, sem passar de ${fmt(p)} z cada. O que faltar não vira ordem.`
		: 'Nenhum anúncio até esse preço agora.';
}

function closeDetail() {
	detail = detalheAbrindo = 0;
	ofertasLista?.para();
	ItemTooltip.hide();
	$('.mw-detail').hidden = true;
	$('.mw-listarea').hidden = false;
}

// ---------------------------------------------------------------- #876: lista de ofertas viva
// A lista (MercadoOfertas, #1019) se atualiza sozinha (aviso do Mercado, a cada 15 s com o detalhe aberto, depois de comprar),
// mas nada muda de lugar embaixo do mouse. Aqui ficam só o resumo do cabeçalho e a faixa "N novas · Mostrar".
function drawResumo() {
	const r = ofertasLista.resumo();
	$('.mw-dsum').textContent = r.n ? `${r.n} oferta${r.n > 1 ? 's' : ''} · ${fmt(r.unidades)} un. · a partir de ${fmt(r.min)} z` : '';
}

function drawNovas() {
	const b = $('.mw-onew');
	if (!b) return;
	const novas = ofertasLista.novas, n = novas.length, min = n ? Math.min(...novas.map(o => o.price)) : 0;
	b.hidden = !n;
	b.textContent = n ? `${n} ${n > 1 ? 'ofertas novas' : 'oferta nova'}, a partir de ${fmt(min)} z · Mostrar` : '';
	b.title = 'Refaz a lista em ordem de preço, já sem os vendidos.';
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
		contaWh();   // #1369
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

/** Vários itens da Mochila para o Armazém (#1629): um pedido por item, uma mensagem no fim. Pilha vai inteira. */
async function depositMany(l) {
	const itens = DragLote.vivos(l, i => invList().find(it => it?.index === i)).filter(i => !i.WearState);
	if (busy || !itens.length) return;
	busy = true;
	let foi = 0, por = '';
	for (const it of itens) {
		message(`Guardando ${foi + 1} de ${itens.length}…`);
		try {
			const p = (await request(`depositar ${it.index} ${it.count || 1}`)).split('|');
			if (p[0] === 'ok') foi++; else por ||= p.slice(1).join('|');
		} catch (e) { por ||= e.message; break; }
	}
	busy = false;
	const fora = itens.length - foi;
	message(`${foi} ${foi === 1 ? 'item guardado' : 'itens guardados'} no Armazém.${fora ? ` ${fora} ${fora === 1 ? 'ficou' : 'ficaram'} de fora: ${por}` : ''}`, fora ? 'error' : 'ok');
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

// saleLock() (trava de venda dos favoritos) mora no MercadoApi (#1019).

// confirmButton = botaoConfirma do MercadoOfertas (#1020): o mesmo botão de 2 cliques em todas as janelas do Mercado.
const confirmButton = botaoConfirma;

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
		.filter(it => it && it.ITID && it.IsIdentified && !it.HireExpireDate && !(locked && it.PlaceETCTab > 0) && !ItemMarks.isLocked(it) && !ItemGuard.cardLock(it))
		.map(it => ({ key: `m${it.index}`, fav: it.PlaceETCTab > 0, item: it }));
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
			sellItems = wh.filter(w => !(locked && w.fav) && !ItemMarks.isLocked(w.item) && !ItemGuard.cardLock(w.item)).map(w => ({ key: `w${w.key}`, fav: w.fav, item: w.item }));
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
		empty: ({ total }) => !sellItems.length ? 'Nada que possa ser anunciado aqui (item com carta fica de fora: Proteções).'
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
	sellRef = await refOf(s.item.ITID, s.item.RefiningLevel);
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
	line('Refino', sellRef.extra ? `+${fmt(sellRef.extra)} z` : '—');   // #1281: sempre na lista, para o formulário não mudar de altura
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
	if (sellRef?.P && p > valorDe(sellRef) * 1.3) box.append(el('span', 'aviso', `Bem acima do mercado (${fmt(valorDe(sellRef))} z): vai demorar${sellRef.extra ? ' ou não vender' : ''}.`));
	else if (lowPrice()) box.append(el('span', 'aviso', `Bem abaixo do mercado (${fmt(valorDe(sellRef))} z).`));
	sellMk?.fila?.(sellRef?.extra ? Math.max(1, p - sellRef.extra) : p, !!sellSel?.item?.RefiningLevel);   // refinado entra na fila pelo que passa do refino
}
let sellMk = null;

/** Preço abaixo de 70% do mercado: o Anunciar pede o 2º clique (#530). */
function lowPrice() {
	return precoBaixo(Math.max(0, Math.floor(+$('.mw-sf-price')?.value || 0)), sellRef);   // #1020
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
const loteRefs = new Map();   // "ITID:refino" -> { ref, at }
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

async function loteRef(id, refino = 0) {
	const k = `${id}:${refino}`, c = loteRefs.get(k);
	if (c && Date.now() - c.at < 60000) return c.ref;
	const ref = await refOf(id, refino);
	loteRefs.set(k, { ref, at: Date.now() });
	return ref;
}

function rulePrice(item, ref) {
	if (!ref?.P) return 0;
	const mode = $('.mw-lote-mode').value;
	if (mode === 'P') return valorDe(ref);
	if (mode === 'min') return Math.max(1, (ref.min ? ref.min - 1 : ref.P) + (ref.extra || 0));
	if (mode === 'pct') return Math.max(1, Math.round(valorDe(ref) * Math.max(1, Math.floor(+$('.mw-lote-pct').value || 100)) / 100));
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
		const ref = await loteRef(g.id, g.item.RefiningLevel || 0);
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
	const text = await MercadoApi.raw('kafraui', line, timeout), cut = text.indexOf('|');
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
		({ key: `k${page}:${chave}`, fav: false, item: asClientItem(id, ref, attr, [c0, c1, c2, c3], opts, qtd, NaN) }))
		.filter(x => !ItemGuard.cardLock(x.item));   // #1282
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
		request, janela: $('#MercadoWindow'), embutido: true, fechar: fechaSellMk, fecharTexto: '× Voltar às ordens', contexto: 'vender',   // #1017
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

async function refreshOrdens(arruma = false) {
	try {
		ordens = (await MercadoApi.ordens()).sort((a, b) => nomeCmp(baseName(a.id), baseName(b.id)) || b.price - a.price);   // #1019
		drawOrdens(arruma);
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
		.filter(x => !x.item.RefiningLevel && !ItemGuard.hasCard(x.item) && !x.item.slot?.card1 && !lockedIds.has(x.item.ITID));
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
// #757/#1628: a mochila mudar (loot do bot, por exemplo) nunca refaz a lista. A SteadyList troca os valores no lugar, não mexe em linha com o
// mouse em cima ou com um botão esperando o 2º clique, e põe a ordem em dia quando o mouse sai ou quando o jogador ordena, busca ou filtra.
let ordTabela = null, ordOfertas = null;   // SteadyList da tabela por item e das ofertas do item aberto
let ordTabBox = null, ordDetBox = null, ordBarra = null, ordRolagem = 0;
let ordTodos = new Map();    // id -> grupo de TODOS os itens com ordem (a tabela mostra os que passam no filtro)
let ordHaveUlt = new Map();  // o que a origem tinha no último desenho (id -> qtd)
const ordTexto = (node, t) => { if (node.textContent !== t) node.textContent = t; };
const ordArmados = () => [...$('.mw-orders').querySelectorAll('.mw-btn.confirm')];
const ordPresa = () => busy || ordArmados().length > 0;
const ordSoltaLista = () => { ordTabela?.release(); ordOfertas?.release(); };
/** O jogador mexeu na lista (ordenar, buscar, abrir, trocar a origem): desarma o que estava armado e arruma na hora. */
function ordRefaz() {
	ordArmados().forEach(b => b.solta());
	drawOrdens(true);
}
/**
 * Botão de vender das ordens. O 1º clique GUARDA o plano: o 2º nunca vende mais nem outra coisa do que o valor que está escrito (#1628).
 * `plano()` = { id, out, z } de agora; `linhas(plano)` = as linhas que ficam destacadas enquanto espera o 2º clique.
 */
function ordBotao({ rotulo, plano, linhas, dica, cls = 'mw-btn' }) {
	let preso = null, acesas = [];
	const un = p => p.out.reduce((t, [, k]) => t + k, 0);
	const b = confirmButton(() => rotulo(un(plano())), () => {
		preso = plano();
		acesas = linhas(preso).filter(Boolean);
		acesas.forEach(r => r.classList.add('armada'));
		b.title = `Clique de novo para vender ${fmt(un(preso))}x ${baseName(preso.id)} por ${fmt(preso.z)} z`;
		return `+${fmt(preso.z)} z?`;
	}, () => vendeTudo(preso.id, preso.out), cls);
	/** Valores novos no mesmo botão; armado, ele não muda até confirmar ou expirar. */
	b.pinta = () => {
		if (b.armado()) return;
		const p = plano(), n = un(p);
		ordTexto(b, rotulo(n));
		b.disabled = !n;
		b.title = dica(p, n);
	};
	b.aoSoltar = () => {
		acesas.forEach(r => r.classList.remove('armada'));
		acesas = [];
		b.pinta();
		setTimeout(ordSoltaLista, 0);
	};
	return b;
}
/** A célula do botão tem largura fixa: troca entre o botão e um traço sem empurrar nada. Armado, o botão fica. */
function ordCelBotao(cel, b, tem, vazio) {
	const quer = tem || b.armado() ? b : null;
	if (quer ? cel.firstChild !== b : cel.textContent !== vazio || cel.firstChild === b) cel.replaceChildren(quer || el('span', 'flat', vazio));
	b.pinta();
}
function ordInvMudou() {
	if (!$('.mw-orders') || !ordens.length) return;
	const have = ordHave();
	const mudou = [];
	for (const id of new Set(ordens.map(o => o.id))) if ((have.get(id) || 0) !== (ordHaveUlt.get(id) || 0)) mudou.push(id);
	if (!mudou.length) return;   // o loot foi de item sem ordem: nada a fazer
	// detalhe aberto, filtro "só o que tenho" ou ordem por "Você tem"/"Vender tudo": pode mudar quem aparece ou a ordem
	if (ordItem ? mudou.includes(ordItem) : ($('.mw-ordmine')?.checked || ordSort.k === 'tem' || ordSort.k === 'ganho')) return drawOrdens();
	ordHaveUlt = have;
	if (ordItem) return;
	for (const id of mudou) {
		const g = ordTodos.get(id), row = ordTabela?.el(id);
		if (!g) continue;
		g.tem = have.get(id) || 0;
		g.plano = ordPlano(g.lista, g.tem);
		if (row) ordPinta(row, g);
	}
}

// ---- a tabela, uma linha por item
function ordLinha(g) {
	const id = g.id, row = el('div', 'mw-ogrow');
	const c = row._c = { g, merc: el('span'), qtd: el('span'), z: el('span', '', ''), cmp: el('span', 'mw-cmp'), tem: el('span'), act: el('span', 'mw-buy') };
	const preco = el('span', 'mw-price');
	preco.append(c.z, c.cmp);
	c.btn = ordBotao({
		rotulo: n => `Vender ${fmt(n)}`,
		plano: () => ({ id, ...c.g.plano }),
		linhas: () => [row],
		dica: (p, n) => `Vende ${fmt(n)} para as ${p.out.length} oferta(s) mais alta(s): +${fmt(p.z)} z`,
	});
	c.act.addEventListener('click', e => e.stopPropagation());
	row.append(iconBox(id), el('span', 'mw-name', baseName(id)), c.merc, c.qtd, preco, c.tem, c.act);
	ItemTooltip.attach(row.children[0], id);
	ItemTooltip.attach(row.children[1], id);
	row.title = 'Clique para ver as ofertas deste item';
	row.addEventListener('click', () => {
		if (!c.g.lista.length) return;
		ordRolagem = $('.mw-orders').scrollTop;
		ordItem = id; ordMarks.clear(); ordRefaz(); $('.mw-orders').scrollTop = 0;
	});
	row.addEventListener('contextmenu', e => itemInfo(id, e));
	return row;
}
function ordPinta(row, g) {
	const c = row._c;
	c.g = g;
	const pct = g.P ? Math.round(g.max * 100 / g.P) : 0;
	ordTexto(c.merc, fmt(g.lista.length));
	ordTexto(c.qtd, fmt(g.qtd));
	ordTexto(c.z, g.lista.length ? `${fmt(g.max)} z` : '—');
	ordTexto(c.cmp, `${pct ? `${pct}% do mercado` : ''}${g.npc ? ` · NPC ${fmt(g.npc)}` : ''}`);
	c.cmp.classList.toggle('up', !!g.npc && g.max > g.npc);
	ordTexto(c.tem, g.tem ? fmt(g.tem) : '—');
	ordCelBotao(c.act, c.btn, g.plano.out.length > 0, '—');
}
function ordCabecalho() {
	const head = el('div', 'mw-ogrow mw-oghead');
	head.append(el('span'));
	for (const [k, t, title] of [['nome', 'Item'], ['merc', 'Comerciantes', 'Quantos comerciantes querem comprar'], ['qtd', 'Querem', 'Quantidade total que pedem'],
		['preco', 'Maior oferta', 'O mais alto que algum comerciante paga (e quanto é do preço de mercado)'], ['tem', 'Você tem', `${ordOrigem()[0].toUpperCase()}${ordOrigem().slice(1)} (a origem escolhida acima), pilhas simples`], ['ganho', 'Vender tudo', 'Quanto recebe vendendo o que tem às ofertas mais altas']]) {
		const c = el('span', `ord${ordSort.k === k ? ' on' : ''}`, t);
		if (title) c.title = title;
		if (ordSort.k === k) c.dataset.seta = ordSort.d > 0 ? '▲' : '▼';
		c.addEventListener('click', () => { if (ordSort.k === k) ordSort.d = -ordSort.d; else { ordSort.k = k; ordSort.d = k === 'nome' ? 1 : -1; } ordRefaz(); });
		head.append(c);
	}
	return head;
}
function ordMonta(box) {
	if (ordTabela) return;
	ordTabBox = el('div');
	ordDetBox = el('div');
	box.replaceChildren(ordTabBox, ordDetBox);
	ordTabela = SteadyList.attach(ordTabBox, {
		area: box, busy: ordPresa, key: g => g.id, make: ordLinha, update: ordPinta,
		// saiu do filtro (acabou na mochila) ou não tem mais ordem: a linha fica no lugar, com os números de agora e sem o que vender
		gone: (row, id) => ordPinta(row, ordTodos.get(id) || { ...row._c.g, lista: [], qtd: 0, max: 0, tem: ordHaveUlt.get(id) || 0, plano: { out: [], z: 0 } }),
		empty: () => !ordens.length ? 'Nenhuma ordem de compra aberta agora.'
			: $('.mw-ordmine')?.checked && !($('.mw-ordsearch')?.value || '').trim() ? `Nenhuma ordem para itens que você tem ${ordOrigem()}.` : 'Nada com esse nome.',
	});
	ordOfertas = SteadyList.attach(ordDetBox, {
		area: box, busy: ordPresa, key: ordKey, make: ordOferta, update: ordPintaOferta,
		gone: row => { row._c.vale = false; ordPintaOferta(row, row._c.o, false); },
		empty: 'Nenhuma ordem de compra deste item agora.',
	});
}
/** `arruma`: o jogador pediu (ou a janela acabou de abrir). Sem ele é mudança automática e nenhuma linha sai do lugar. */
function drawOrdens(arruma = false) {
	const box = $('.mw-orders');
	if (!box) return;
	ordMonta(box);
	if (arruma && ordArmados().length) arruma = false;   // resposta que chegou com um botão esperando o 2º clique
	const have = ordHave();
	ordHaveUlt = have;
	const res = $('.mw-ordres');
	if (res) {
		const z = ordens.reduce((t, o) => t + o.qty * o.price, 0);
		res.textContent = ordens.length ? `${fmt(ordens.length)} ordens · ${fmt(z)} z reservados pelos comerciantes (pagam na hora, sem teto)` : '';
	}
	const todos = new Map();
	for (const o of ordens) {
		let g = todos.get(o.id);
		if (!g) todos.set(o.id, g = { id: o.id, lista: [], qtd: 0, max: 0, P: o.P, npc: o.npc });
		g.lista.push(o); g.qtd += o.qty; g.max = Math.max(g.max, o.price);
	}
	for (const g of todos.values()) { g.tem = have.get(g.id) || 0; g.plano = ordPlano(g.lista, g.tem); }
	ordTodos = todos;
	if (ordItem && arruma && !todos.has(ordItem)) ordItem = 0;   // sozinho não troca de tela: as ofertas ficam desligadas até o Voltar
	ordTabBox.hidden = !!ordItem;
	ordDetBox.hidden = !ordItem;
	if (ordItem) return drawOrdItem(arruma);
	const q = ($('.mw-ordsearch')?.value || '').trim().toLowerCase();
	const onlyMine = $('.mw-ordmine')?.checked;
	const busca = terms(q);
	const grupos = [...todos.values()].filter(g => (!onlyMine || g.tem) && matches(baseName(g.id), busca));
	const val = { nome: g => baseName(g.id), merc: g => g.lista.length, qtd: g => g.qtd, preco: g => g.max, pct: g => (g.P ? g.max / g.P : 0), tem: g => g.tem, ganho: g => g.plano.z };
	const f = val[ordSort.k] || val.preco;
	grupos.sort((a, b) => { const x = f(a), y = f(b); return (typeof x === 'string' ? nomeCmp(x, y) : x - y) * ordSort.d || nomeCmp(baseName(a.id), baseName(b.id)); });
	if (arruma || !ordTabBox.firstChild) ordTabela.top(ordCabecalho());
	ordTabela.set(grupos, arruma);
}

// ---- as ofertas do item aberto
const ordTem = () => ordHaveUlt.get(ordItem) || 0;
const ordVivas = () => ordTodos.get(ordItem)?.lista || [];
function ordOferta(o) {
	const row = el('div', 'mw-odrow');
	const c = row._c = { o, vale: true, ck: el('input'), quer: el('span'), z: el('span'), cmp: el('span', 'mw-cmp'), total: el('span', 'mw-price mw-total'), act: el('span', 'mw-buy') };
	c.ck.type = 'checkbox';
	c.ck.addEventListener('change', () => { if (c.ck.checked) ordMarks.add(ordKey(c.o)); else ordMarks.delete(ordKey(c.o)); row.classList.toggle('on', c.ck.checked); ordBarra?.pinta(); });
	c.btn = ordBotao({
		rotulo: n => `Vender ${fmt(n)}`,
		plano: () => ({ id: c.o.id, ...(c.vale ? ordPlano([c.o], ordTem()) : { out: [], z: 0 }) }),
		linhas: () => [row],
		dica: (p, n) => `Vende ${fmt(n)} para ${c.o.seller}: +${fmt(p.z)} z`,
	});
	const preco = el('span', 'mw-price');
	preco.append(c.z, c.cmp);
	row.append(c.ck, el('span', 'mw-seller', o.seller), c.quer, preco, c.total, c.act);
	row.addEventListener('click', e => { if (c.ck.disabled || e.target.closest('button, input')) return; c.ck.checked = !c.ck.checked; c.ck.dispatchEvent(new Event('change')); });
	return row;
}
function ordPintaOferta(row, o, vale = true) {
	const c = row._c, marcada = vale && ordMarks.has(ordKey(o));
	c.o = o; c.vale = vale;
	c.ck.checked = marcada;
	c.ck.disabled = !vale;
	row.classList.toggle('on', marcada);
	row.classList.toggle('foi', !vale);
	const pct = o.P ? Math.round(o.price * 100 / o.P) : 0;
	ordTexto(c.quer, vale ? fmt(o.qty) : '—');
	ordTexto(c.z, `${fmt(o.price)} z`);
	ordTexto(c.cmp, `${pct ? `${pct}% do mercado` : ''}${o.npc ? ` · NPC ${fmt(o.npc)}` : ''}`);
	c.cmp.classList.toggle('up', !!o.npc && o.price > o.npc);
	ordTexto(c.total, vale ? `${fmt(o.qty * o.price)} z` : '—');
	ordCelBotao(c.act, c.btn, vale && ordTem() > 0, vale ? 'não tem' : 'encerrada');
}
/** Barra do item aberto (Voltar, nome, "você tem", vender) e o cabeçalho das ofertas; montada uma vez por item. */
function ordMontaBarra(id) {
	const bar = el('div', 'mw-odbar'), head = el('div', 'mw-odrow mw-oghead');
	const voltar = el('button', 'mw-btn', '‹ Voltar');
	voltar.addEventListener('click', () => { ordItem = 0; ordMarks.clear(); ordRefaz(); $('.mw-orders').scrollTop = ordRolagem; });
	const nome = el('b', '', baseName(id)), info = el('span', 'mw-cmp');
	ItemTooltip.attach(nome, id);
	const todas = el('input'); todas.type = 'checkbox'; todas.title = 'Marcar todas';
	const linhas = p => p.out.map(([o]) => ordOfertas.el(ordKey(o)));
	const m = ordBotao({
		rotulo: n => n ? `Vender às marcadas (${fmt(n)})` : 'Vender às marcadas', linhas,
		plano: () => ({ id, ...ordPlano(ordVivas().filter(o => ordMarks.has(ordKey(o))), ordTem()) }),
		dica: () => 'Vende só para as ofertas marcadas, as mais altas primeiro',
	});
	const t = ordBotao({
		rotulo: n => `Vender tudo (${fmt(n)})`, linhas, cls: 'mw-btn buy',
		plano: () => ({ id, ...ordPlano(ordVivas(), ordTem()) }),
		dica: () => 'Vende o que você tem às ofertas mais altas primeiro',
	});
	bar.append(voltar, iconBox(id), nome, info, m, t);
	todas.addEventListener('change', () => {
		ordMarks.clear();
		if (todas.checked) for (const o of ordVivas()) ordMarks.add(ordKey(o));
		for (const o of ordVivas()) { const r = ordOfertas.el(ordKey(o)); if (r) ordPintaOferta(r, o); }
		ordBarra.pinta();
	});
	head.append(todas, el('span', '', 'Comerciante'), el('span', '', 'Quer'), el('span', '', 'Paga por unidade'), el('span', '', 'Total'), el('span'));
	ordBarra = {
		id,
		pinta() {
			const lista = ordVivas();
			ordTexto(info, `${fmt(lista.length)} comerciante(s) querem ${fmt(lista.reduce((s, o) => s + o.qty, 0))} · você tem ${fmt(ordTem())}`);
			m.pinta(); t.pinta();
			todas.checked = lista.length > 0 && lista.every(o => ordMarks.has(ordKey(o)));
		},
	};
	ordOfertas.top(bar, head);
}
function drawOrdItem(arruma) {
	const lista = [...ordVivas()].sort((a, b) => b.price - a.price);
	const vivas = new Set(lista.map(ordKey));
	for (const k of [...ordMarks]) if (!vivas.has(k)) ordMarks.delete(k);
	if (ordBarra?.id !== ordItem) { ordOfertas.clear(); ordMontaBarra(ordItem); arruma = true; }
	ordOfertas.set(lista, arruma);
	ordBarra.pinta();
}

/** Vende para várias ofertas em sequência (a mochila é relida a cada uma); para no primeiro erro. */
async function vendeTudo(id, plano) {
	if (busy) { message('Espere terminar o que está em andamento e clique de novo.', 'warn'); return; }
	if (!plano.length) return;
	if (ItemMarks.lockedIds().includes(id)) { message('Esse item está travado na mochila (Alt+clique destrava).', 'error'); return; }
	busy = true;
	let feitas = 0, unid = 0, z = 0, erro = '';
	const deFora = sellSrc !== 'm';
	try { await ordTraz(id, plano.reduce((t, [, q]) => t + q, 0)); } catch (e) { erro = e.message; }
	const simples = () => sellFromInventory().filter(x => x.item.ITID === id && !x.item.RefiningLevel && !ItemGuard.hasCard(x.item) && !x.item.slot?.card1);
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
	else message(erro ? erro + sobra : `${baseName(id)} não está mais na mochila: nada foi vendido.`, 'error');   // #1628: saiu entre os dois cliques
	ordMarks.clear();
	await refreshSell();
	await refreshOrdens();
	ordSoltaLista();   // o mouse pode ter saído da lista durante a venda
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
		const r = await MercadoApi.meus();   // #1019: leitor compartilhado
		meus.saldo = r.saldo;
		meus.zeny = r.zeny;
		setSide(meus.zeny);
		meus.an = r.an;
		meus.or = r.or;
		meus.hi = r.hi;
		maxAn = r.max || maxAn;   // anuncios_max (servidor novo manda no fim)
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
		request, janela: $('#MercadoWindow'), altura: position.mkg || 260, fechar: fechaOrdSel, contexto: 'gerenciar',   // #1017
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
/** Título e bordas somados ao corpo mínimo; converte o tamanho salvo antes do #1016 (h = altura do corpo). */
function applySize() {
	const box = $('#MercadoWindow'), body = $('.mw-body');
	const chrome = box && body ? box.offsetHeight - body.offsetHeight : 0;   // título + bordas
	MIN.h = SIZE.h + chrome;
	if (!position.rs) {
		position.rs = 1;
		position.bh = position.h > SIZE.h ? Math.round(position.h + chrome) : 0;
		if (position.w <= SIZE.w) position.w = 0;
		delete position.h;
		position.save?.();
	}
	resizer?.apply();
}
function applySplit() {
	const box = $('.mw-orders');
	const body = $('.mw-body');
	if (!box || !body) return;
	const h = body.offsetHeight || SIZE.h;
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
	resizer = WinResize.attach(MercadoWindow, {
		box: () => $('#MercadoWindow'), prefs: position, min: MIN, keyH: 'bh',
		onResize: () => applySplit(),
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
	refino_pct: ['Valor do refino (%)', 'parte do custo médio da Forja (zeny e minério) que o comerciante soma ao preço do item limpo; 80 = 80%, 0 = refino não vale nada'],
	anuncio_repetido: ['Anunciar item já anunciado (0/1)', '1 = pode criar outro anúncio de um item que já tem anúncio seu; 0 = um anúncio por item'],
	anuncio_e_ordem: ['Anúncio e ordem do mesmo item (0/1)', '1 = pode vender e ter ordem de compra do mesmo item ao mesmo tempo; 0 = bloqueia (proteção)'],
	extras_peso: ['Itens extras: frequência nas lojas', 'peso do tema dos itens marcados em Preço de itens › "Lojas fake vendem"; os temas normais têm peso 1 a 3 (0 = nenhuma loja vende os extras)'],
	lote_k_pct: ['Unidades por compra, pela procura (%)', 'este número × a raiz dos comerciantes por dia do item = unidades por compra dos seus anúncios. 50 = ~5 un. num item com 100 comerciantes por dia; 100 = o dobro; 0 = sempre 1 unidade'],
	lote_valor_base: ['Zeny por compra (limita as unidades)', 'unidades por compra = no máximo este valor ÷ preço da unidade; item mais caro que isso continua vendendo, de 1 em 1'],
	lote_max: ['Máximo de unidades por compra', 'limite da compra média, em unidades; atacadistas podem levar até 4× isso'],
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
	if (!catalog) {
		const vazio = el('div', 'mw-empty', catalogErr ? 'Sem resposta do servidor. Clique aqui para tentar de novo ↻' : 'Carregando o catálogo...');
		if (catalogErr) { vazio.style.cursor = 'pointer'; vazio.addEventListener('click', () => { catalogErr = false; drawAiResults(); loadCatalog().then(drawAiResults); }); }
		box.append(vazio);
		return;
	}
	const onlyNew = $('.mw-ai-onlynew')?.checked;
	// o preço do item criado mora no Editor de itens (#1072): aqui ele não entra, para não haver dois preços
	const criado = catalog.some(c => c.criado && matches(baseName(c.id), t));
	const hits = catalog.filter(c => !c.criado && matches(baseName(c.id), t) && !(onlyNew && aiAdjusted.has(c.id))).slice(0, 40);
	if (!hits.length) { box.append(el('div', 'mw-empty', criado ? 'Item criado por você: mude o preço no Editor de itens → Dados → Mercado.' : onlyNew ? 'Nenhum item NÃO ajustado com esse nome.' : 'Nenhum item do mercado com esse nome.')); return; }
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
/** `volta`: reabertura sozinha depois do teleporte; as listas atualizam sem sair do lugar. */
function showTab(name, volta = false) {
	tab = name;
	root().querySelectorAll('.mw-nav[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
	root().querySelectorAll('.mw-page').forEach(p => { p.hidden = p.dataset.page !== name; });
	ItemTooltip.hide();
	if (name === 'armazem') refreshWh();
	else if (name === 'vender') { refreshOrdens(!volta).then(refreshSell).then(() => drawOrdens(!volta)).then(kafraPaginas); }
	else if (name === 'gerenciar') refreshSaldo();
	else if (name === 'admin') refreshAdmin();
	else { refreshLista(); if (detail) ofertasLista.vivo().then(() => ofertasLista.agenda(vivoCond)); }   // #876: voltou ao detalhe aberto
	if (name === 'vender') setTimeout(applySplit, 0);
	if (name !== 'gerenciar' && name !== 'comprar') refreshSaldo();
}

MercadoWindow.setTransport = fn => { MercadoApi.setTransport(fn); };   // #1019: a ponte entrega aqui; a fila mora no MercadoApi
/** #209: a fila de pedidos da janela, usada pelo MarketPrices (preço base para ordenar). */
MercadoWindow.marketRequest = (line, timeout) => request(line, timeout);

// "Informação do Mercado" no tooltip de item do jogo inteiro (ItemTooltip):
// pergunta ao servidor pela mesma fila de pedidos da janela.
ItemTooltip.setMarket(async id => {
	if (!MercadoApi.ready()) return null;
	const p = (await request(`info ${id}`, 10000)).split('|');
	if (p[0] !== 'ok') return null;
	MarketPrices.set(id, +p[2]);   // #209
	return { P: +p[2], min: +p[3], stock: +p[4], idx: +p[5], npc: +p[6], dem: +p[7], mvp: p[8] === '1' };
});

/** `@@event mercado abrir` abre a janela (o `loja` fica com o MercadoStreet). */
MercadoWindow.serverEvent = function (text) {
	const op = String(text || '').trim().split(/\s+/)[0];
	if (op === 'abrir') this.open();
	else if (op === 'criados') {   // #1072: item do Editor de itens entrou, saiu ou mudou de preço
		catalog = catalogLoading = null;
		priceCache.clear();
		page = 0;   // os preços foram esquecidos: a ordem por preço lê de novo (#1276)
		MarketPrices.clear();
		ItemTooltip.resetMarket();
		if (this.__active && tab === 'comprar') refreshLista(true);
	}
	else if (op === 'venda') {   // #777: um anúncio vendeu / uma ordem encheu (S_Avisos)
		MercadoAvisos.venda(String(text).trim().slice(6));
		if (this.__active && tab === 'gerenciar') refreshSaldo();
		// #876: ordem atendida / anúncio vendido com as ofertas de um item abertas: atualiza sem mexer embaixo do mouse
		if (this.__active && tab === 'comprar' && detail) setTimeout(() => ofertasLista?.vivo(), 300);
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
	const volta = keepOpen && !this.__active;   // o teleporte (Fly Wing do bot) tirou a janela da tela
	keepOpen = true;
	if (!this.__active) this.append();
	showTab(tab, volta);
};
MercadoWindow.close = function () { keepOpen = false; novoDesde = 0; if (detail) closeDetail(); this.remove(); };
/** #1021: abre direto no detalhe de um item (botão "Abrir no Mercado Central" da janela Mercado do item). */
MercadoWindow.openItem = function (id) {
	tab = 'comprar';
	this.open();
	openDetail(+id);
};
MercadoWindow.toggle = function () { if (this.__active) this.close(); else this.open(); };

MercadoWindow.init = function () {
	// #1019: a lista de anúncios do detalhe é o componente compartilhado (a janela Mercado do item usa o mesmo)
	ofertasLista = MercadoOfertas.create($('.mw-offers'), {
		nome: true, itemInfo,
		mensagem: message,
		vazio: 'Ninguém vendendo agora. Crie uma ordem de compra acima: os vendedores do mercado enchem com o tempo.',
		aoMudar: () => { drawResumo(); drawNovas(); drawOrderHint(); },
		depoisDeComprar: r => {
			if (r.ok) ChatBox.addText(`[Mercado] ${r.text}`, ChatBox.TYPE.BLUE, ChatBox.FILTER.PUBLIC_LOG);
			refreshLista(true);
			refreshSaldo();
		},
	});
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
	// "Refinados" só existe em oferta: os dois filtros juntos dariam sempre lista vazia, então um desliga o outro
	$('.mw-onlyref').addEventListener('change', () => { page = 0; if ($('.mw-onlyref').checked) $('.mw-showall').checked = false; drawCats(); drawRows(); });
	$('.mw-album').addEventListener('change', e => {   // #1369
		e.target.classList.toggle('on', !!e.target.value);
		page = 0;
		albumPronto = albumErr = false;   // relê o Álbum e o Armazém: podem ter mudado desde a última vez
		drawRows();
	});
	$('.mw-showall').addEventListener('change', async () => { page = 0; if ($('.mw-showall').checked) $('.mw-onlyref').checked = false; if ($('.mw-showall').checked) await loadCatalog(); drawCats(); drawRows(); });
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
		ordArmados().forEach(b => b.solta());   // o que estava armado era da origem antiga
		sellSrc = e.target.value;
		clearPicks(); selectSell(null);
		if (sellSrc[0] === 'k' && pickMode) setPickMode(false);
		$('.mw-pick-toggle').style.display = sellSrc[0] === 'k' ? 'none' : '';   // #751: da Kafra, um item por vez (o lote vem depois)
		sellItems = []; drawSellGrid();
		refreshSell().then(() => drawOrdens(true));   // "Você tem" e "Só o que eu tenho" seguem a origem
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
	$('.mw-ordsearch').addEventListener('input', ordRefaz);
	$('.mw-ordmine').addEventListener('change', ordRefaz);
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
	$('.mw-orefresh').addEventListener('click', () => ofertasLista.recarregar());
	$('.mw-onew').addEventListener('click', () => ofertasLista.recarregar());
	// trava mudou na mochila -> a aba Vender se refaz (travados somem)
	ItemMarks.onChange(() => { if (this.__active && tab === 'vender') { refreshSell(); drawOrdens(); } });
	ItemGuard.onChange(() => { if (this.__active && tab === 'vender' && sellSrc[0] !== 'k') refreshSell(); });   // #1282: ligou/desligou a proteção de carta
	// o jogo não pode ler as teclas digitadas na busca
	root().querySelectorAll('input').forEach(i => i.addEventListener('keydown', e => e.stopPropagation()));
	const grid = $('.mw-whgrid');
	grid.addEventListener('dragover', e => { e.preventDefault(); grid.classList.add('dropping'); });
	grid.addEventListener('dragleave', () => grid.classList.remove('dropping'));
	grid.addEventListener('drop', onGridDrop);
	DragLote.destino(grid, { de: ['Inventory'], marca: e => grid.classList.toggle('dropping', !!e), soltar: depositMany });
	DragLote.destino(MercadoWindow, { de: ['Inventory'], soltar: () => {}, aceita: () => 'Solte na grade do Armazém. Anunciar é um item por vez, porque cada um tem o seu preço.' });
};

MercadoWindow.onAppend = function () {
	hookInventory();
	// #1368: voltou do teleporte com as ofertas de um item abertas: continua nelas (o showTab atualiza a lista sem mexer na tela)
	if (detail && (detalheAbrindo || detalheDe !== Session.GID)) openDetail(detail);
	applySize();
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
	ofertasLista?.para();   // #876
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
	MercadoRapido.reabre?.();   // #1021: a janela Mercado do item volta depois do teleporte se estava aberta
	pedeResumo();
};
// #777: ao entrar com um personagem, uma vez, o resumo do que vendeu com a conta fora (o servidor apaga ao responder).
// Espera o mapa assentar: pedido feito durante o warp se perde.
let resumoDe = '';
function pedeResumo() {
	const quem = `${Session.AID || 0}:${Session.GID || 0}`;
	if (!MercadoApi.ready() || quem === resumoDe || quem === '0:0') return;
	resumoDe = quem;
	setTimeout(() => request('fora', 15000).then(MercadoAvisos.fora).catch(() => { resumoDe = ''; }), 3000);
}

export default UIManager.addComponent(MercadoWindow);
export const mercadoIcon = UIManager.addComponent(MercadoIcon);

// Abrir/fechar o Mercado (#571): era Alt+X fixo no código; agora é do hub, com Alt+X de padrão e trocável na tela Atalhos.
Hotkeys.register({
	id: 'mercado.open', label: 'Abrir o Mercado Central', module: 'Mercado', group: 'itens',
	default: { code: 'KeyX', alt: true }, icon: mercadoIcon,
	when: () => MercadoApi.ready(),   // sem ponte = ainda fora do jogo
	run: () => MercadoWindow.toggle(),
});
