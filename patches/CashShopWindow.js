/**
 * UI/Components/CashShopWindow/CashShopWindow.js — Cash Shop nova (#681, épico 49), no lugar da janela nativa `CashShop`.
 *
 * Lista inteira (sem páginas) em Lista ou Cards, aba Tudo, Favoritos, Comprar de novo e as abas do GM (ordem, nome e ícone
 * no servidor), busca por nome, ID, descrição e o que a caixa dá, Comprar na hora ou pelo Carrinho (sempre à vista), Conteúdo
 * da caixa com a chance de cada item, saldo e ganho do dia. Prévia aprovada: ro-source/docs/cashshop/preview.html.
 *
 * Servidor: módulo `caixas` do Midgard (caixas.hpp), ponte @caixasui:
 *   loja <versão> -> saldo, ganho do dia, teto; abas e itens só quando a versão mudou ("same":1 = a lista guardada vale)
 *   lcat add|ren|ico|del|ord|az ... e lit <aba> <ids> (GM 99) -> a versão muda e a janela baixa a lista de novo.
 * Compra: pacote nativo CZ_SE_PC_BUY_CASHITEM_LIST (aba nativa do item, até 99 por linha). O resultado (um pacote por item
 * entregue) chega pelo gancho em Engine/MapEngine/CashShop.js (`__cashShopWindow.onBuyResult`). Abrir: o ícone da loja manda
 * o pedido nativo e a resposta (SE_CASHSHOP_OPEN, com o saldo) abre esta janela (`openFromServer`); a nativa fica viva e escondida.
 * Favoritos e últimas compras: ClientData `cash` (conta). Larguras, tamanho, vista e ordem: Preferences 'CashShopWindow'.
 * Conteúdo das caixas: CashShopConteudo.json (scripts/cashshop-gen.py, do item_db).
 *
 * Desempenho (DESEMPENHO.md): cada linha e cada cartão nasce uma vez por versão da lista e fica guardado por id; aba, busca,
 * filtro e ordem só reordenam os nós prontos (e nada se a lista visível não mudou); ☆, saldo e "tenho" mexem só no que mudou;
 * busca espera 150 ms; texto dobrado de cada item calculado uma vez; linhas e cartões com content-visibility; arte dos cartões
 * só quando aparece (um IntersectionObserver para a janela inteira, desligado ao fechar).
 * Instalado por scripts/mochila/cashshop_window.py. Doc: ro-source/CAIXAS-PROJECT.md → "Cash Shop nova".
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import DB from 'DB/DBManager.js';
import Client from 'Core/Client.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import Network from 'Network/NetworkManager.js';
import PACKET from 'Network/PacketStructure.js';
import ClientData from 'Plugins/Ragnarok/ClientData.mjs';
import { searchItems } from 'Plugins/Ragnarok/PluginWindows.mjs';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemTooltip, { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import CONTEUDO from './CashShopConteudo.json';

const CMD = 'caixasui';
const MIN = { tw: 160, cw: 240, list: 320, h: 460 };
const prefs = Preferences.get('CashShopWindow', { w: 1180, h: 720, tw: 210, cw: 290, view: 'list', sort: 'rel' }, 1.0);

const CSS = `
:host{--ui-mod:#d9a441}
#CashShopWindow{display:flex;flex-direction:column;position:relative;min-height:${MIN.h}px}
.cs-title{touch-action:none}
.cs-top{display:flex;gap:10px;align-items:center;padding:var(--ui-pad) var(--ui-pad) 0;flex-wrap:wrap}
.cs-top>.ui-search{flex:1;min-width:220px}
.bal{display:flex;flex-direction:column;gap:3px;min-width:190px}
.bal .v{display:flex;align-items:baseline;gap:6px}
.bal .v b{font-size:calc(var(--ui-fs) + 5px);color:var(--ui-gold);font-variant-numeric:tabular-nums}
.bal .v small,.bal .d{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.bal .d{display:flex;justify-content:space-between;gap:8px}
.bal .ui-progress{height:5px}
.chips{display:flex;gap:6px;align-items:center;padding:8px var(--ui-pad) 0;flex-wrap:wrap}
.chips .grow{flex:1}
.chips .n{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
.cs-body{flex:1;min-height:0;display:grid;grid-template-columns:var(--tw,210px) 9px minmax(${MIN.list}px,1fr) 9px var(--cw,290px);padding:var(--ui-pad)}
.split{cursor:col-resize;position:relative;touch-action:none}
.split::after{content:"";position:absolute;top:4px;bottom:4px;left:4px;width:1px;background:transparent}
.split:hover::after,.split.on::after{background:var(--ui-ac);width:2px;left:3.5px}
.side{display:flex;flex-direction:column;gap:4px;min-height:0;min-width:0}
.side .tabsc{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden}
.ui-tabs.vert>button{display:grid;grid-template-columns:22px minmax(0,1fr) auto;gap:8px;width:100%;align-items:center;text-align:left}
.ui-tabs.vert>button .t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ui-tabs.vert>button .n{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);font-variant-numeric:tabular-nums;text-align:right;min-width:2ch}
.ui-tabs.vert>button .ti{width:22px;height:22px;display:grid;place-items:center;color:var(--ui-tx-3)}
.ui-tabs.vert>button .ti img{max-width:22px;max-height:22px}
.ui-tabs.vert>button .grip,.ui-tabs.vert>button .ed{display:none}
.editing .ui-tabs.vert>button.cat{grid-template-columns:10px 22px minmax(0,1fr) auto 22px;gap:6px;cursor:grab;border:1px dashed var(--ui-line-2);margin-bottom:3px}
.editing .ui-tabs.vert>button.cat .grip{display:block;color:var(--ui-tx-3);text-align:center;font-size:calc(var(--ui-fs) - 1px)}
.editing .ui-tabs.vert>button.cat .ti{cursor:pointer;border-radius:var(--ui-r-sm);outline:1px dashed var(--ui-line-2)}
.editing .ui-tabs.vert>button.cat .ti:hover{outline-color:var(--ui-ac)}
.editing .ui-tabs.vert>button.cat .ed{display:grid;place-items:center;width:22px;height:22px;border-radius:var(--ui-r-sm);color:var(--ui-tx-2);cursor:pointer}
.editing .ui-tabs.vert>button.cat .ed:hover{background:var(--ui-ac-soft);color:var(--ui-tx)}
.ui-tabs.vert>button.lifted{position:fixed;z-index:200;cursor:grabbing;border:1px solid var(--ui-ac);box-shadow:var(--ui-shadow);background:var(--ui-panel);opacity:.97;pointer-events:none}
.ui-tabs.vert .ph{border:2px dashed var(--ui-ac-line);background:var(--ui-ac-soft);border-radius:var(--ui-r-md);margin-bottom:3px}
.side .sep{margin:8px 0 2px 8px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);text-transform:uppercase;letter-spacing:.05em}
.editbar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:6px 8px;border-radius:var(--ui-r-md);background:var(--ui-ac-soft);border:1px solid var(--ui-ac-line);font-size:calc(var(--ui-fs) - 2px);color:var(--ui-tx-2)}
.editbar span{flex:1}
.editbar[hidden],.editbar [hidden],.gm[hidden]{display:none}
.side .gm{padding-top:8px}
.main{min-height:0;min-width:0;display:flex;flex-direction:column;background:var(--ui-panel);border:1px solid var(--ui-line);border-radius:var(--ui-r-md);overflow:hidden}
.scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:auto}
.cs-tbl{table-layout:auto}
.cs-tbl td{vertical-align:middle;height:44px;padding-top:2px;padding-bottom:2px}
.cs-tbl tbody tr{content-visibility:auto;contain-intrinsic-size:auto 49px}
.cs-tbl .ic{width:34px;padding-right:0}
.nm{min-width:180px}
.nm b{font-weight:600}
.nm .hit{display:block;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:520px}
.nm .hit:empty{display:none}
mark{background:color-mix(in srgb,var(--ui-warn) 35%,transparent);color:inherit;border-radius:2px;padding:0 1px}
.id{color:var(--ui-tx-3);font-variant-numeric:tabular-nums;white-space:nowrap}
td.id,th.r,td.r{text-align:right}
.pr{white-space:nowrap;font-variant-numeric:tabular-nums;font-weight:600;color:var(--ui-gold)}
.pr.no{color:var(--ui-bad)}
.own{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);white-space:nowrap}
.cat{color:var(--ui-tx-3);white-space:nowrap}
.editing .catb{cursor:pointer;border-bottom:1px dashed var(--ui-ac-line);color:var(--ui-tx-2)}
.editing .catb:hover{color:var(--ui-tx)}
.acts{white-space:nowrap;display:flex;gap:4px;justify-content:flex-end}
.star{all:unset;cursor:pointer;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) + 3px);line-height:1;padding:0 4px}
.star.on{color:var(--ui-gold)}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(176px,1fr));gap:10px;padding:10px}
.card{position:relative;display:flex;flex-direction:column;gap:6px;padding:10px;background:var(--ui-card-bg);border:1px solid var(--ui-line);border-radius:var(--ui-r-md);box-shadow:var(--ui-shadow-sm);content-visibility:auto;contain-intrinsic-size:auto 290px}
.card:hover{border-color:var(--ui-ac-line)}
.card .art{height:132px;display:grid;place-items:center;border-radius:var(--ui-r-sm);border:1px solid var(--ui-line)}
.card .art img{max-height:124px;max-width:100%}
.card .star{position:absolute;top:12px;right:10px}
.card>b{font-weight:600;line-height:1.25;min-height:2.5em}
.card .meta{display:flex;justify-content:space-between;align-items:baseline;gap:6px}
.card .hit{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.card .hit:empty{display:none}
.card .acts{justify-content:stretch}
.card .acts .ui-btn{flex:1}
.cart{min-width:0;display:flex;flex-direction:column;min-height:0;background:var(--ui-panel);border:1px solid var(--ui-line);border-radius:var(--ui-r-md)}
.cart .hd{padding:8px 10px;display:flex;align-items:center;gap:6px;border-bottom:1px solid var(--ui-line)}
.cart .hd h3{margin:0;font-size:calc(var(--ui-fs) + 1px)}
.cart .lines{flex:1;min-height:0;overflow-y:auto}
.cart .ln{display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:8px;align-items:center;padding:6px 10px;border-bottom:1px solid var(--ui-line)}
.cart .ln .nmc{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cart .ln small{display:block;color:var(--ui-tx-3)}
.cart .ln .ui-num input{width:40px}
.cart .tot{padding:10px;display:flex;flex-direction:column;gap:4px;border-top:1px solid var(--ui-line-2)}
.cart .tot>div{display:flex;justify-content:space-between}
.cart .tot .big b{font-size:calc(var(--ui-fs) + 3px)}
.ui-badge[hidden],.ui-btn[hidden]{display:none}
.cs-msg{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
.cs-msg.bad{color:var(--ui-bad)}
.cs-msg.ok{color:var(--ui-ok)}
.ui-dialog{z-index:120}
.ui-dialog[hidden]{display:none}
.ui-dialog>.box{width:min(440px,92%)}
.ui-dialog.big>.box{width:min(640px,94%);max-height:88%;display:flex;flex-direction:column}
.ui-dialog.big .il{flex:1;min-height:0;overflow-y:auto;margin:0 14px;border:1px solid var(--ui-line);border-radius:var(--ui-r-md);background:var(--ui-panel)}
.ui-dialog .pad{padding:4px 14px 10px;line-height:1.5}
.buy{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;align-items:center;padding:4px 14px 10px}
.buy .art{grid-row:span 4;width:96px;height:120px;display:grid;place-items:center;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm)}
.buy .art img{max-width:92px;max-height:116px}
.buy .r{display:flex;justify-content:space-between;align-items:center}
.chance{display:flex;align-items:center;justify-content:flex-end;gap:8px;font-variant-numeric:tabular-nums}
.chance .ui-progress{width:70px;height:5px}
.pick{display:flex;flex-direction:column;gap:8px;padding:0 14px 10px}
.pick .res{height:300px;overflow-y:auto;border:1px solid var(--ui-line);border-radius:var(--ui-r-md);background:var(--ui-panel)}
.pick .po{display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:8px;align-items:center;padding:4px 10px;cursor:pointer;border-bottom:1px solid var(--ui-line)}
.pick .po:hover{background:var(--ui-ac-soft)}
.pick .po small{color:var(--ui-tx-3);font-variant-numeric:tabular-nums}
.rz{position:absolute;z-index:5;touch-action:none}
.rz.e{top:30px;right:-3px;bottom:8px;width:7px;cursor:ew-resize}
.rz.s{left:8px;right:8px;bottom:-3px;height:7px;cursor:ns-resize}
.rz.se{right:1px;bottom:1px;width:14px;height:14px;cursor:nwse-resize;background:linear-gradient(315deg,transparent 50%,var(--ui-line-2) 50%,var(--ui-line-2) 60%,transparent 60%,transparent 70%,var(--ui-line-2) 70%,var(--ui-line-2) 80%,transparent 80%)}
`;

const HTML = `<div id="CashShopWindow" class="ui-win">
<div class="cs-title ui-win-title"><span class="ui-title-text">Cash Shop</span>
	<button class="ui-titlebtn cs-help" title="Como funciona">?</button>
	<button class="ui-titlebtn ui-x cs-close" title="Fechar (Esc)">×</button></div>
<div class="cs-top">
	<div class="bal">
		<div class="v"><b class="cs-pts">0</b><small>pontos</small></div>
		<div class="ui-progress exp cs-daybar" style="--v:0%"><i></i></div>
		<div class="d"><span class="cs-day">Hoje: 0</span><span>zera 00:00</span></div>
	</div>
	<input data-ui-search class="ui-input cs-q" placeholder="Buscar por nome, ID, descrição ou o que a caixa dá (ex.: tengu)">
	<div class="ui-seg cs-view"><button data-view="list">☰ Lista</button><button data-view="cards">▦ Cards</button></div>
	<span class="ui-select"><select class="cs-sort"><option value="rel">Relevância</option><option value="nome">Nome</option><option value="pa">Preço ↑</option><option value="pd">Preço ↓</option><option value="id">ID</option></select></span>
</div>
<div class="chips">
	<button class="ui-chip" data-f="afford">Cabe no saldo</button>
	<button class="ui-chip" data-f="own" title="Mochila e Kafra (as páginas da Kafra contam pelo último Índice)">Já tenho</button>
	<button class="ui-chip" data-f="box">Só caixas</button>
	<span class="grow"></span><span class="n cs-count"></span>
</div>
<div class="cs-body">
	<div class="side">
		<div class="editbar" hidden><span class="eb-t"></span><button class="ui-btn sm ghost cs-az" title="Desfaz a ordem arrastada e volta a ordenar as abas pelo nome">Voltar à ordem alfabética</button></div>
		<div class="tabsc"><div class="ui-tabs vert cs-tabs"></div></div>
		<div class="gm" hidden><button class="ui-btn sm ghost cs-edit" style="width:100%">✎ Editar abas (GM)</button></div>
	</div>
	<div class="split" data-split="tw" title="Arraste para mudar a largura das abas"></div>
	<div class="main"><div class="scroll cs-list"></div></div>
	<div class="split" data-split="cw" title="Arraste para mudar a largura do carrinho"></div>
	<div class="cart">
		<div class="hd"><h3>🛒 Carrinho</h3><span class="ui-badge cs-cartn" hidden>0</span><span style="flex:1"></span><button class="ui-btn sm ghost cs-clear" hidden>Esvaziar</button></div>
		<div class="lines cs-lines"></div>
		<div class="tot cs-tot"></div>
	</div>
</div>
<div class="ui-win-foot"><span class="cs-msg">Os pontos vêm do tempo online e dos abates, até o teto do dia. A compra usa o pacote nativo do jogo.</span></div>
<div class="rz e" data-rz="e"></div><div class="rz s" data-rz="s"></div><div class="rz se" data-rz="se" title="Arraste para redimensionar · clique duplo volta ao tamanho padrão"></div>
<div class="ui-dialog cs-dlg" hidden><div class="box"><h3 class="dl-t"></h3><div class="dl-b"></div><div class="acts dl-a"></div></div></div>
<div class="ui-dialog big cs-cont" hidden><div class="box"><h3 class="ct-t"></h3><p class="ui-muted ct-s" style="margin:0 14px 8px"></p><div class="il ct-l"></div><div class="acts"><button class="ui-btn ct-x">Fechar</button></div></div></div>
</div>`;

// ------------------------------------------------------------------ estado
const win = new GUIComponent('CashShopWindow', CSS);
win.render = () => HTML;
win.needFocus = true;

let ask = null;
let ver = 0;                    // versão da lista guardada (0 = nada)
let gm = false, manual = false;
let pts = 0, hoje = 0, teto = 0;
let cats = [];                  // [{ id, name, icon }] na ordem do servidor
let items = new Map();          // id -> { id, p, tab, cat }
let tab = 'tudo', q = '', editing = false;
const F = { afford: false, own: false, box: false };
const fav = new Set();
let recent = [];                // últimas compras, mais nova primeiro (até 15)
const cart = new Map();         // id -> quantidade
let owned = new Map();          // id -> quantidade na Mochila + Kafra
let busy = null;                // compra esperando os resultados
let loading = null;             // pedido `loja` em andamento

const rowEl = new Map(), cardEl = new Map();   // nós prontos por id (valem até a versão mudar)
const textIdx = new Map();                      // id -> { n, d, df, c: [[nome, dobrado]] }
let lastSig = '';                               // assinatura da lista desenhada (aba/busca/filtros/ordem/vista)
let hits = new Set();                           // ids com linha "contém:/descrição:" agora
let artObs = null;

const $ = sel => win.getRoot()?.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = n => Number(n || 0).toLocaleString('pt-BR');
const coll = new Intl.Collator('pt-BR', { sensitivity: 'base' });
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const name = id => itemName?.(id) || DB.getItemInfo(id)?.identifiedDisplayName || `#${id}`;
const unpack = s => { try { return decodeURIComponent(s); } catch { return s; } };
const pack = s => encodeURIComponent(String(s)).replace(/'/g, '%27');
const catName = id => (cats.find(c => c.id === id) || {}).name || 'Sem aba';
const isBox = id => !!CONTEUDO[id];

function msg(text, kind = '') {
	const el = $('.cs-msg');
	if (!el) return;
	el.textContent = text;
	el.className = `cs-msg ${kind}`;
}

async function call(line, timeout = 8000) {
	if (!ask) throw new Error('Servidor indisponível.');
	const text = await ask(CMD, line, timeout);
	const bar = text.indexOf('|');
	const head = bar < 0 ? text : text.slice(0, bar), body = bar < 0 ? '' : text.slice(bar + 1);
	if (head !== 'ok') throw new Error(body || 'Resposta inesperada do servidor.');
	return body ? JSON.parse(body) : {};
}

// ------------------------------------------------------------------ dados
/** Pede saldo e ganho do dia; a lista só vem se a versão mudou. */
function load(force = false) {
	if (loading) return loading;
	if (!items.size) $('.cs-list').innerHTML = '<div class="ui-empty" style="padding:40px"><span class="ui-spinner"></span> Abrindo a loja…</div>';
	loading = (async () => {
		try {
			const d = await call(`loja ${force ? 0 : ver}`, 15000);
			pts = d.pts; hoje = d.hoje; teto = d.teto; gm = !!d.gm;
			if (!d.same) {
				ver = d.v;
				manual = !!d.man;
				cats = (d.cat || []).map(([id, n, icon]) => ({ id, name: unpack(n), icon }));
				if (!manual) cats.sort((a, b) => coll.compare(a.name, b.name));
				items = new Map((d.it || []).map(([id, p, t, c]) => [id, { id, p, tab: t, cat: c }]));
				resetNodes();
				owned = countOwned();
			}
			if (tab !== 'tudo' && tab !== 'fav' && tab !== 'recent' && tab !== 'sem' && !cats.some(c => c.id === tab)) tab = 'tudo';
			drawAll();
		} catch (e) {
			if (!items.size) $('.cs-list').innerHTML = `<div class="ui-empty" style="padding:40px">Não consegui abrir a loja.<br><small>${esc(e.message)}</small></div>`;
			msg(e.message, 'bad');
		} finally {
			loading = null;
		}
	})();
	return loading;
}

function resetNodes() {
	rowEl.clear();
	cardEl.clear();
	hits.clear();
	lastSig = '';
	artObs?.disconnect();
	const list = $('.cs-list');
	if (list) list.textContent = '';
}

function idx(id) {
	let t = textIdx.get(id);
	if (t) return t;
	const inf = DB.getItemInfo(id) || {};
	const raw = Array.isArray(inf.identifiedDescriptionName) ? inf.identifiedDescriptionName : [inf.identifiedDescriptionName || ''];
	const d = raw.map(l => String(l || '').replace(/\^[0-9a-fA-F]{6}/g, '')).filter(l => l.trim() && !/^_{3,}$/.test(l.trim())).join(' • ');
	t = { n: fold(name(id)), d, df: fold(d), c: (CONTEUDO[id] || []).map(([i]) => { const nm = name(i); return [nm, fold(nm)]; }) };
	textIdx.set(id, t);
	return t;
}

function hl(s, qq) {
	const p = fold(s).indexOf(qq);
	if (p < 0) return esc(s);
	return esc(s.slice(0, p)) + '<mark>' + esc(s.slice(p, p + qq.length)) + '</mark>' + esc(s.slice(p + qq.length));
}
/** null = não bate; { rank, hit } (hit = texto da 2ª linha, já escapado). */
function match(id, qq) {
	if (!qq) return { rank: 0 };
	const t = idx(id);
	if (t.n.includes(qq) || String(id) === qq) return { rank: t.n.startsWith(qq) ? 0 : 1 };
	const c = t.c.find(x => x[1].includes(qq));
	if (c) return { rank: 3, hit: `contém: ${hl(c[0], qq)}` };
	const p = t.df.indexOf(qq);
	if (p >= 0) { const a = Math.max(0, p - 30); return { rank: 2, hit: `descrição: ${a ? '…' : ''}${hl(t.d.slice(a, p + qq.length + 50), qq)}…` }; }
	return null;
}

function rows() {
	const qq = fold(q.trim()), out = [];
	for (const o of items.values()) {
		if (tab === 'fav' && !fav.has(o.id)) continue;
		if (tab === 'recent' && !recent.includes(o.id)) continue;
		if (tab === 'sem' && o.cat) continue;
		if (typeof tab === 'number' && o.cat !== tab) continue;
		if (F.afford && o.p > pts) continue;
		if (F.own && !owned.get(o.id)) continue;
		if (F.box && !isBox(o.id)) continue;
		const m = match(o.id, qq);
		if (m) out.push({ o, ...m });
	}
	const by = {
		nome: (a, b) => coll.compare(name(a.o.id), name(b.o.id)),
		pa: (a, b) => a.o.p - b.o.p, pd: (a, b) => b.o.p - a.o.p, id: (a, b) => a.o.id - b.o.id,
	};
	const sort = prefs.sort;
	out.sort(sort === 'rel' || !by[sort]
		? (a, b) => a.rank - b.rank || (tab === 'recent' ? recent.indexOf(a.o.id) - recent.indexOf(b.o.id) : coll.compare(name(a.o.id), name(b.o.id)))
		: by[sort]);
	return out;
}

/** Mochila + Kafra (índice das páginas por conta, StoragePages #174). */
function countOwned() {
	const m = new Map();
	const add = (id, n) => { if (items.has(id)) m.set(id, (m.get(id) || 0) + n); };
	for (const it of Inventory.list || []) if (it) add(Number(it.ITID), Number(it.count) || 1);
	try {
		const ix = Preferences.get('StoragePagesIndex', { byAccount: {} }, 1.0).byAccount?.[String(Session.AID || 0)] || {};
		for (const page of Object.values(ix)) for (const [id, n] of Object.entries(page?.items || {})) add(Number(id), Number(n) || 0);
	} catch { /* sem índice */ }
	return m;
}

// ------------------------------------------------------------------ nós (uma vez por versão)
const starHtml = id => `<button class="star${fav.has(id) ? ' on' : ''}" data-fav="${id}" title="${fav.has(id) ? 'Tirar dos favoritos' : 'Favoritar'}">${fav.has(id) ? '★' : '☆'}</button>`;
const btnsHtml = id => `${isBox(id) ? `<button class="ui-btn sm ghost" data-cont="${id}" title="O que pode sair">Conteúdo</button>` : ''}<button class="ui-btn sm pri" data-buy="${id}">Comprar</button><button class="ui-btn sm" data-add="${id}" title="Pôr no carrinho">+ 🛒</button>`;
const ownTxt = id => owned.get(id) ? `×${fmt(owned.get(id))}` : '';

function row(o) {
	let tr = rowEl.get(o.id);
	if (tr) return tr;
	tr = document.createElement('tr');
	tr.dataset.id = o.id;
	tr.innerHTML = `<td style="width:22px">${starHtml(o.id)}</td><td class="ic"></td>
		<td class="nm"><b>${esc(name(o.id))}</b><span class="hit"></span></td><td class="id">${o.id}</td>
		<td class="cat"><span class="catb" data-catb="${o.id}">${esc(catName(o.cat))}</span></td><td class="r own">${ownTxt(o.id)}</td>
		<td class="r"><span class="pr${o.p > pts ? ' no' : ''}">${fmt(o.p)} pts</span></td><td><div class="acts">${btnsHtml(o.id)}</div></td>`;
	tr.children[1].append(ItemSlot.create(o.id, { count: 0 }));
	ItemTooltip.attach(tr.children[2].firstElementChild, o.id, { note: () => `${fmt(o.p)} pontos` });
	tr._pr = tr.querySelector('.pr');
	tr._own = tr.children[5];
	tr._hit = tr.querySelector('.hit');
	tr._star = tr.querySelector('.star');
	tr._cat = tr.querySelector('.catb');
	rowEl.set(o.id, tr);
	return tr;
}

function card(o) {
	let c = cardEl.get(o.id);
	if (c) return c;
	c = document.createElement('div');
	c.className = 'card';
	c.dataset.id = o.id;
	c.innerHTML = `${starHtml(o.id)}<div class="art"></div><b>${esc(name(o.id))}</b>
		<div class="meta"><span class="id">ID ${o.id}<span class="own">${owned.get(o.id) ? ' · tenho ' + ownTxt(o.id) : ''}</span></span><span class="pr${o.p > pts ? ' no' : ''}">${fmt(o.p)} pts</span></div>
		<div class="hit"></div><div class="cat"><span class="catb" data-catb="${o.id}">${esc(catName(o.cat))}</span></div><div class="acts">${btnsHtml(o.id)}</div>`;
	ItemTooltip.attach(c.children[1], o.id, { note: () => `${fmt(o.p)} pontos` });
	ItemTooltip.attach(c.children[2], o.id, { note: () => `${fmt(o.p)} pontos` });
	c._pr = c.querySelector('.pr');
	c._own = c.querySelector('.meta .own');
	c._hit = c.querySelector('.hit');
	c._star = c.querySelector('.star');
	c._cat = c.querySelector('.catb');
	c._art = c.children[1];
	artObs?.observe(c._art);
	cardEl.set(o.id, c);
	return c;
}

/** Ilustração (a mesma da loja nativa); sem ilustração, o ícone. Só quando o cartão aparece. */
function loadArt(box) {
	if (box._done) return;
	box._done = true;
	artObs?.unobserve(box);
	const id = Number(box.parentElement?.dataset.id), inf = DB.getItemInfo(id);
	const fallback = () => { if (!box.firstChild) box.append(ItemSlot.create(id, { count: 0, tooltip: false })); };
	if (!inf?.identifiedResourceName) return fallback();
	try {
		Client.loadFile(`${DB.INTERFACE_PATH}collection/${inf.identifiedResourceName}.bmp`, url => {
			if (!url) return fallback();
			const img = new Image();
			img.alt = '';
			img.src = url;
			box.append(img);
		}, fallback);
	} catch { fallback(); }
}

// ------------------------------------------------------------------ desenho
function drawAll() {
	drawTop();
	drawTabs();
	drawList(true);
	drawCart();
}

function drawTop() {
	const set = (sel, v) => { const el = $(sel); if (el && el.textContent !== v) el.textContent = v; };
	set('.cs-pts', fmt(pts));
	set('.cs-day', teto ? `Hoje: ${fmt(hoje)} / ${fmt(teto)}` : `Hoje: ${fmt(hoje)} (sem teto)`);
	$('.cs-daybar')?.style.setProperty('--v', `${teto ? Math.min(100, Math.round(100 * hoje / teto)) : 0}%`);
	$('.gm').hidden = !gm;
	if (!gm && editing) editing = false;
	$('.cs-body').classList.toggle('editing', editing);
	$('.editbar').hidden = !editing;
	$('.cs-az').hidden = !manual;
	const eb = manual ? 'Ordem escolhida por você. Arraste ⠿ para mudar.' : 'Abas em ordem alfabética. Arraste ⠿ para escolher outra ordem.';
	set('.eb-t', eb);
	set('.cs-edit', editing ? '✓ Terminar edição' : '✎ Editar abas (GM)');
	for (const b of win.getRoot().querySelectorAll('.cs-view button')) b.classList.toggle('on', b.dataset.view === prefs.view);
	$('.cs-sort').value = prefs.sort;
}

function drawTabs() {
	const el = $('.cs-tabs');
	if (!el) return;
	const n = new Map();
	let sem = 0;
	for (const o of items.values()) { if (o.cat) n.set(o.cat, (n.get(o.cat) || 0) + 1); else sem++; }
	const onSale = id => items.has(id);
	const fixed = (k, ic, t, count) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}"><span class="ti">${ic}</span><span class="t">${t}</span><span class="n">${count}</span></button>`;
	el.innerHTML = fixed('tudo', '▦', 'Tudo', items.size)
		+ fixed('fav', '★', 'Favoritos', [...fav].filter(onSale).length)
		+ fixed('recent', '↻', 'Comprar de novo', recent.filter(onSale).length)
		+ '<div class="sep">Categorias</div>'
		+ cats.map((c, i) => `<button data-tab="${c.id}" data-i="${i}" class="cat ${tab === c.id ? 'on' : ''}"><span class="grip" title="Arraste para mudar a ordem">⠿</span>`
			+ `<span class="ti" data-ico="${i}"${editing ? ' title="Escolher o ícone"' : ''}></span><span class="t" title="${esc(c.name)}">${esc(c.name)}</span>`
			+ `<span class="n">${n.get(c.id) || 0}</span><span class="ed" data-menu="${i}" title="Ícone, renomear, apagar">⋯</span></button>`).join('')
		+ (sem ? fixed('sem', '∅', 'Sem aba', sem) : '')
		+ (editing ? '<button data-newtab><span class="ti">＋</span><span class="t">Nova aba</span></button>' : '');
	// ícones das abas: o ItemSlot.img carrega pelo cache do jogo (13 imagens, só nesta passada)
	cats.forEach((c, i) => { if (c.icon) el.querySelector(`[data-i="${i}"] .ti`)?.append(ItemSlot.img({ ITID: c.icon, IsIdentified: 1 })); });
}

/** Reordena os nós prontos; `force` = refaz mesmo com a mesma assinatura (lista nova, saldo, "tenho"). */
function drawList(force = false) {
	const list = $('.cs-list');
	if (!list || !items.size) return;
	const sig = [ver, tab, q.trim(), prefs.sort, prefs.view, F.afford && pts, F.own, F.box, tab === 'fav' ? [...fav].join() : '', tab === 'recent' ? recent.join() : ''].join('|');
	if (!force && sig === lastSig) return;
	lastSig = sig;
	const r = rows();
	const count = `${r.length} de ${items.size} itens`;
	if ($('.cs-count').textContent !== count) $('.cs-count').textContent = count;
	// linha "contém/descrição": limpa só as que tinham e não têm mais
	const now = new Set();
	for (const { o, hit } of r) if (hit) now.add(o.id);
	for (const id of hits) if (!now.has(id)) { const a = rowEl.get(id)?._hit, b = cardEl.get(id)?._hit; if (a) a.textContent = ''; if (b) b.textContent = ''; }
	hits = now;
	if (!r.length) {
		list.innerHTML = `<div class="ui-empty" style="padding:40px">Nada encontrado${q.trim() ? ` para “${esc(q.trim())}”` : ''}.<br><small>A busca olha nome, ID, descrição e o que as caixas dão.</small></div>`;
		return;
	}
	if (prefs.view === 'cards') {
		let grid = list.querySelector(':scope > .cards');
		if (!grid) { list.textContent = ''; grid = document.createElement('div'); grid.className = 'cards'; list.append(grid); }
		for (const { o, hit } of r) { const c = card(o); if (hit && c._hit.innerHTML !== hit) c._hit.innerHTML = hit; }
		grid.replaceChildren(...r.map(x => cardEl.get(x.o.id)));
	} else {
		let body = list.querySelector(':scope > table > tbody');
		if (!body) {
			list.innerHTML = `<table class="ui-table cs-tbl"><thead><tr><th></th><th class="ic"></th><th>Item</th><th class="r">ID</th><th>Aba</th><th class="r">Tenho</th><th class="r">Preço</th><th></th></tr></thead><tbody></tbody></table>`;
			body = list.querySelector('tbody');
		}
		for (const { o, hit } of r) { const tr = row(o); if (hit && tr._hit.innerHTML !== hit) tr._hit.innerHTML = hit; }
		body.replaceChildren(...r.map(x => rowEl.get(x.o.id)));
	}
}

/** Saldo mudou: só os preços que trocaram de "cabe" para "não cabe" (ou o contrário). */
function refreshPrices() {
	for (const o of items.values()) {
		const no = o.p > pts;
		for (const n of [rowEl.get(o.id), cardEl.get(o.id)]) if (n && n._pr.classList.contains('no') !== no) n._pr.classList.toggle('no', no);
	}
}
function refreshOwned() {
	const next = countOwned();
	for (const id of new Set([...owned.keys(), ...next.keys()])) {
		if (owned.get(id) === next.get(id)) continue;
		owned.set(id, next.get(id));
		const tr = rowEl.get(id), c = cardEl.get(id);
		if (tr) tr._own.textContent = ownTxt(id);
		if (c) c._own.textContent = next.get(id) ? ` · tenho ${ownTxt(id)}` : '';
	}
	owned = next;
}
function refreshStar(id) {
	const on = fav.has(id);
	for (const n of [rowEl.get(id), cardEl.get(id)]) if (n) {
		n._star.classList.toggle('on', on);
		n._star.textContent = on ? '★' : '☆';
		n._star.title = on ? 'Tirar dos favoritos' : 'Favoritar';
	}
}
function refreshCatLabels(ids) {
	for (const id of ids) {
		const o = items.get(id);
		if (!o) continue;
		for (const n of [rowEl.get(id), cardEl.get(id)]) if (n) n._cat.textContent = catName(o.cat);
	}
}

function drawCart() {
	const lines = $('.cs-lines'), tot = $('.cs-tot');
	if (!lines) return;
	for (const id of [...cart.keys()]) if (!items.has(id)) cart.delete(id);   // saiu da loja
	let n = 0, total = 0;
	for (const [id, k] of cart) { n += k; total += items.get(id).p * k; }
	$('.cs-cartn').hidden = !n;
	$('.cs-cartn').textContent = n;
	$('.cs-clear').hidden = !n;
	lines.textContent = '';
	if (!cart.size) lines.innerHTML = '<div class="ui-empty" style="padding:24px">Carrinho vazio.<br><small>Use “+ 🛒” num item.</small></div>';
	for (const [id, k] of cart) {
		const ln = document.createElement('div');
		ln.className = 'ln';
		ln.innerHTML = `<span></span><div class="nmc"><span>${esc(name(id))}</span><small>ID ${id} · ${fmt(items.get(id).p)} pts</small></div>
			<div class="ui-num" data-cq="${id}"><button data-d="-1">−</button><input value="${k}" inputmode="numeric"><button data-d="1">+</button></div>`;
		ln.firstChild.append(ItemSlot.create(id, { count: 0 }));
		lines.append(ln);
	}
	const falta = total - pts;
	tot.innerHTML = `<div><span>Itens</span><span>${n}</span></div><div class="big"><span>Total</span><b class="pr${falta > 0 ? ' no' : ''}">${fmt(total)} pts</b></div>
		<div><span>Saldo depois</span><span class="${falta > 0 ? 'ui-down' : ''}">${fmt(pts - total)} pts</span></div>
		${falta > 0 ? `<div class="ui-note bad" style="margin-top:4px">Faltam ${fmt(falta)} pontos.</div>` : ''}
		<button class="ui-btn pri lg cs-buyall" ${!n || falta > 0 || busy ? 'disabled' : ''} style="margin-top:6px">Comprar tudo</button>`;
}

// ------------------------------------------------------------------ diálogos
function dlg(title, body, acts) {
	$('.dl-t').textContent = title;
	$('.dl-b').innerHTML = body;
	const a = $('.dl-a');
	a.innerHTML = acts.map(([l, c], i) => `<button class="ui-btn ${c}" data-a="${i}">${l}</button>`).join('');
	a.onclick = e => {
		const b = e.target.closest('[data-a]');
		if (!b) return;
		const f = acts[Number(b.dataset.a)][2];
		if (!f || f() !== false) $('.cs-dlg').hidden = true;
	};
	$('.cs-dlg').hidden = false;
	return $('.dl-b');
}

function buyDialog(id) {
	const o = items.get(id);
	if (!o) return;
	let k = 1;
	const body = dlg('Comprar', '', [['Cancelar', 'ghost'], ['Comprar', 'pri', () => { if (o.p * k > pts || busy) return false; buy([[id, k]]); }]]);
	const draw = () => {
		const no = o.p * k > pts;
		body.innerHTML = `<div class="buy"><div class="art"></div>
			<div><b>${esc(name(id))}</b> <span class="id">ID ${id}</span></div>
			<div class="r"><span>Quantidade</span><div class="ui-num bq"><button data-d="-1">−</button><input value="${k}" inputmode="numeric"><button data-d="1">+</button></div></div>
			<div class="r"><span>Total</span><b class="pr${no ? ' no' : ''}">${fmt(o.p * k)} pts</b></div>
			<div class="r"><span>Saldo depois</span><span class="${no ? 'ui-down' : ''}">${fmt(pts - o.p * k)} pts</span></div></div>`;
		const art = body.querySelector('.art');
		art.parentElement.dataset.id = id;
		loadArt(art);
	};
	draw();
	body.onclick = e => { const b = e.target.closest('.bq button'); if (b) { k = Math.max(1, Math.min(999, k + Number(b.dataset.d))); draw(); } };
	body.onchange = e => { if (e.target.closest('.bq')) { k = Math.max(1, Math.min(999, parseInt(e.target.value, 10) || 1)); draw(); } };
}

function contents(id) {
	const x = CONTEUDO[id] || [];
	$('.ct-t').textContent = `${name(id)} (ID ${id}): o que pode sair`;
	$('.ct-s').textContent = x.every(r => r[2] === 100) ? 'Ao abrir, você recebe tudo isto.' : `Ao abrir, sai um destes (${x.length} itens). Chance de cada um:`;
	const l = $('.ct-l');
	l.innerHTML = `<table class="ui-table"><thead><tr><th class="ic"></th><th>Item</th><th class="r">ID</th><th class="r">Qtd.</th><th class="r">Chance</th></tr></thead><tbody>${
		[...x].sort((a, b) => a[2] - b[2]).map(([i, n, c]) => `<tr data-id="${i}"><td class="ic"></td><td class="nm"><b>${esc(name(i))}</b></td><td class="id">${i}</td><td class="r">${fmt(n)}</td>
			<td class="r"><span class="chance">${c === 100 ? '' : `<span class="ui-progress" style="--v:${Math.min(100, c * 3)}%"><i></i></span>`}${c === 100 ? 'garantido' : c.toLocaleString('pt-BR') + '%'}</span></td></tr>`).join('')}</tbody></table>`;
	for (const tr of l.querySelectorAll('tr[data-id]')) {
		const i = Number(tr.dataset.id);
		tr.children[0].append(ItemSlot.create(i, { count: 0 }));
		ItemTooltip.attach(tr.children[1].firstElementChild, i);
	}
	$('.cs-cont').hidden = false;
}

function help() {
	dlg('Como funciona', `<div class="pad">
		<b>Busca</b>: procura no nome e no ID, depois na descrição e no que as caixas dão (ex.: “tengu” acha a caixa que pode dar Tengu Shoes).<br>
		<b>☆</b> favorita o item (fica na conta). <b>Comprar de novo</b> lista as suas últimas compras.<br>
		<b>Comprar</b> compra na hora; <b>+ 🛒</b> junta no carrinho para comprar vários de uma vez.<br>
		<b>Conteúdo</b> mostra o que a caixa pode dar e a chance de cada item.<br>
		<b>Já tenho</b> conta a Mochila e a Kafra (as páginas da Kafra pelo último Índice).<br>
		Pontos: tempo online e abates${teto ? `, até ${fmt(teto)} por dia` : ''}. Arraste as divisórias para mudar a largura das abas e do carrinho.</div>`,
	[['Entendi', 'pri']]);
}

// ------------------------------------------------------------------ compra (pacote nativo)
const ERR = {
	1: 'Erro do servidor.', 2: 'Pontos insuficientes.', 3: 'Item não está à venda.', 4: 'Peso acima do limite.',
	5: 'Mochila sem espaço.', 6: 'Não dá para comprar agora (troca aberta?).', 7: 'Quantidade acima do máximo do item.',
	8: 'Parte da compra falhou.', 9: 'Limite de runas.', 10: 'Limite do item.', 11: 'Erro desconhecido.', 12: 'Servidor ocupado; tente de novo.',
};
function buy(lines) {
	if (busy) return;
	const list = [];
	for (const [id, k] of lines) {
		const o = items.get(id);
		if (!o) continue;
		for (let left = k; left > 0; left -= 99) list.push({ itemId: id, amount: Math.min(99, left), tab: o.tab });   // o servidor aceita até 99 por linha
	}
	if (!list.length) return;
	const pkt = new PACKET.CZ.SE_PC_BUY_CASHITEM_LIST();
	pkt.kafraPoints = 0;
	pkt.item_list = list;
	busy = { ids: lines.map(l => l[0]), fromCart: lines.length > 1 || cart.has(lines[0][0]), err: 0, ok: 0, t: 0 };
	busy.t = setTimeout(settle, 6000);   // sem resposta nenhuma: libera
	msg('Comprando…');
	drawCart();
	Network.sendPacket(pkt);
}
function settle() {
	const b = busy;
	if (!b) return;
	busy = null;
	clearTimeout(b.t);
	if (b.ok) {
		recent = [...b.ids, ...recent.filter(id => !b.ids.includes(id))].slice(0, 15);
		ClientData.touch('cash');
		if (b.fromCart && !b.err) cart.clear();
	}
	if (b.err) msg(`${ERR[b.err] || 'A compra falhou.'}${b.ok ? ' O que deu certo já está na mochila.' : ''}`, 'bad');
	else if (b.ok) msg('Compra feita: os itens estão na mochila.', 'ok');
	else msg('Sem resposta do servidor. Confira a mochila antes de comprar de novo.', 'bad');
	refreshPrices();
	refreshOwned();
	drawTop();
	drawCart();
	if (tab === 'recent' || F.afford || F.own) drawList(true);
	else drawTabs();
}

// ------------------------------------------------------------------ abas (GM)
async function gmCall(line, okText) {
	try {
		await call(line);
		await load();
		if (okText) msg(okText, 'ok');
	} catch (e) { msg(e.message, 'bad'); }
}
function catMenu(i, x, y) {
	const c = cats[i];
	PopupMenu.open(x, y, [
		{ label: 'Escolher o ícone', icon: '🖼', action: () => pickIcon(c) },
		{ label: 'Renomear', icon: '✎', action: () => renameCat(c) },
		{ label: 'Apagar aba', icon: '×', danger: true, action: () => deleteCat(c) },
	]);
}
function nameDialog(title, value, done) {
	const body = dlg(title, `<div class="pad"><input class="ui-input nm-in" maxlength="40" style="width:100%" placeholder="Nome da aba"></div>`,
		[['Cancelar', 'ghost'], ['Salvar', 'pri', () => { const v = body.querySelector('.nm-in').value.trim(); if (!v) return false; done(v); }]]);
	const inp = body.querySelector('.nm-in');
	inp.value = value;
	setTimeout(() => inp.focus(), 0);
}
const renameCat = c => nameDialog('Renomear aba', c.name, v => gmCall(`lcat ren ${c.id} ${pack(v)}`, 'Aba renomeada.'));
const newCat = () => nameDialog('Nova aba', '', v => gmCall(`lcat add ${pack(v)}`, 'Aba criada.'));
function deleteCat(c) {
	const n = [...items.values()].filter(o => o.cat === c.id).length;
	const body = dlg('Apagar aba', `<div class="pad">Apagar a aba <b>${esc(c.name)}</b>? ${n ? `Nenhum item sai da loja: os <b>${n} itens</b> dela vão para
		<span class="ui-select"><select class="del-to">${cats.filter(x => x !== c).map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}<option value="0">Sem aba (só em Tudo)</option></select></span>` : 'Ela está vazia.'}</div>`,
	[['Cancelar', 'ghost'], ['Apagar', 'danger', () => { const to = n ? Number(body.querySelector('.del-to').value) : 0; if (tab === c.id) tab = 'tudo'; gmCall(`lcat del ${c.id} ${to}`, 'Aba apagada.'); }]]);
}
function pickIcon(c) {
	const body = dlg(`Ícone da aba "${c.name}"`, `<div class="pick"><input data-ui-search class="ui-input pk-q" placeholder="Nome ou ID do item…"><div class="res pk-r"></div></div>`,
		[['Sem ícone', 'ghost', () => gmCall(`lcat ico ${c.id} 0`)], ['Cancelar', 'ghost']]);
	try { UiTheme.searchAll(body); } catch { /* fica o campo simples */ }
	const res = body.querySelector('.pk-r'), inp = body.querySelector('.pk-q');
	const draw = () => {
		res.textContent = '';
		const found = inp.value.trim() ? searchItems(inp.value, 60) : [...items.keys()].slice(0, 60).map(id => ({ id, name: name(id) }));
		if (!found.length) { res.innerHTML = '<div class="ui-empty" style="padding:20px">Nada encontrado.</div>'; return; }
		for (const it of found) {
			const po = document.createElement('div');
			po.className = 'po';
			po.innerHTML = `<span></span><span>${esc(it.name || name(it.id))}</span><small>${it.id}</small>`;
			po.firstChild.append(ItemSlot.create(it.id, { count: 0, tooltip: false }));
			po.addEventListener('click', () => { $('.cs-dlg').hidden = true; gmCall(`lcat ico ${c.id} ${it.id}`, 'Ícone trocado.'); });
			res.append(po);
		}
	};
	let t = 0;
	inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(draw, 150); });
	draw();
	setTimeout(() => inp.focus(), 0);
}
/** Muda a aba de um item (modo edição): menu com as abas. */
function itemCatMenu(id, x, y) {
	const o = items.get(id);
	PopupMenu.open(x, y, [
		...cats.map(c => ({ label: c.name, checked: o.cat === c.id, action: () => setItemCat(id, c.id) })),
		'-',
		{ label: 'Sem aba (só em Tudo)', checked: !o.cat, action: () => setItemCat(id, 0) },
	]);
}
async function setItemCat(id, cat) {
	try {
		const d = await call(`lit ${cat} ${id}`);
		items.get(id).cat = cat;
		ver = d.v;                 // a mudança é só esta: a lista guardada continua valendo
		refreshCatLabels([id]);
		drawTabs();
		if (typeof tab === 'number' || tab === 'sem') drawList(true);
	} catch (e) { msg(e.message, 'bad'); }
}

// arrastar a aba para mudar a ordem (a aba sobe e segue o mouse; um espaço marca onde cai)
let lift = null;
function liftStart(e) {
	const rowB = e.target.closest('button.cat');
	if (!editing || !rowB || e.button || e.target.closest('.ed') || e.target.closest('[data-ico]')) return;
	e.preventDefault();
	const r = rowB.getBoundingClientRect(), ph = document.createElement('div');
	ph.className = 'ph';
	ph.style.height = `${r.height}px`;
	lift = { row: rowB, ph, dy: e.clientY - r.top, x: r.left, w: r.width, y0: e.clientY, moved: false };
	addEventListener('pointermove', liftMove);
	addEventListener('pointerup', liftEnd, { once: true });
}
function liftMove(e) {
	if (!lift) return;
	const { row: rowB, ph } = lift;
	if (!lift.moved) {
		if (Math.abs(e.clientY - lift.y0) < 4) return;
		lift.moved = true;
		rowB.after(ph);
		rowB.classList.add('lifted');
		rowB.style.width = `${lift.w}px`;
		rowB.style.left = `${lift.x}px`;
	}
	rowB.style.top = `${e.clientY - lift.dy}px`;
	const others = [...$('.cs-tabs').querySelectorAll('button.cat:not(.lifted)')];
	const over = others.find(b => { const r = b.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
	if (over) over.before(ph); else if (others.length) others[others.length - 1].after(ph);
}
function liftEnd() {
	removeEventListener('pointermove', liftMove);
	const l = lift;
	lift = null;
	if (!l?.moved) return;
	l.ph.replaceWith(l.row);
	l.row.classList.remove('lifted');
	l.row.removeAttribute('style');
	l.row.dataset.noClick = '1';
	const order = [...$('.cs-tabs').querySelectorAll('button.cat')].map(b => cats[Number(b.dataset.i)]);
	if (order.some((c, i) => c !== cats[i])) {
		cats = order;
		manual = true;
		drawTop();
		drawTabs();
		gmCall(`lcat ord ${order.map(c => c.id).join(',')}`);
	}
}

// ------------------------------------------------------------------ janela
win.setTransport = fn => { ask = fn; };

/** Resposta do pedido nativo de abrir a loja (ícone): abre esta janela no lugar da nativa. */
win.openFromServer = function (pkt) {
	pts = Number(pkt?.cashPoints) || 0;
	this.open();
	return true;
};
win.open = function () {
	if (!this.__active) this.append();
	else this.focus?.();
	refreshOwned();
	refreshPrices();
	drawTop();
	load();
};
win.close = function () { this.remove(); };
/** Clique no ícone da loja com a janela aberta: fecha (true = o ícone não pede a nativa). */
win.toggleIcon = function () { if (!this.__active) return false; this.close(); return true; };
/** Resultado de compra (um pacote por item entregue). true = era desta janela. */
win.onBuyResult = function (pkt) {
	if (!busy) return false;
	pts = Number(pkt.cashPoints) || pts;
	if (pkt.result === 0) busy.ok++;
	else busy.err = busy.err || pkt.result;
	clearTimeout(busy.t);
	busy.t = setTimeout(settle, 350);   // os itens chegam em sequência: espera o último
	return true;
};

win.onAppend = function () {
	artObs = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) loadArt(e.target); }, { root: $('.cs-list'), rootMargin: '200px' });
	for (const c of cardEl.values()) if (!c._art._done) artObs.observe(c._art);
};
win.onRemove = function () {
	artObs?.disconnect();
	artObs = null;
	$('.cs-dlg').hidden = true;
	$('.cs-cont').hidden = true;
	try { Network.sendPacket(new PACKET.CZ.CASH_SHOP_CLOSE()); } catch { /* sem sessão */ }
};

function applySize() {
	const el = $('#CashShopWindow');
	const minW = prefs.tw + prefs.cw + MIN.list + 60;
	el.style.width = `${Math.max(minW, Math.min(prefs.w, window.innerWidth - 20))}px`;
	el.style.height = `${Math.max(MIN.h, Math.min(prefs.h, window.innerHeight - 40))}px`;
	$('.cs-body').style.setProperty('--tw', `${prefs.tw}px`);
	$('.cs-body').style.setProperty('--cw', `${prefs.cw}px`);
}
const savePrefs = () => { try { prefs.save(); } catch { /* cheio */ } };

win.init = function () {
	prefs.tw = Math.max(MIN.tw, Number(prefs.tw) || 210);
	prefs.cw = Math.max(MIN.cw, Number(prefs.cw) || 290);
	applySize();
	this._host.style.left = `${Math.max(0, (window.innerWidth - $('#CashShopWindow').offsetWidth) / 2)}px`;
	this._host.style.top = '40px';
	this.draggable('.cs-title');
	const root = this.getRoot();

	let qT = 0;
	$('.cs-q').addEventListener('input', e => { const v = e.target.value; clearTimeout(qT); qT = setTimeout(() => { q = v; $('.cs-list').scrollTop = 0; drawList(); }, 150); });
	$('.cs-sort').addEventListener('change', e => { prefs.sort = e.target.value; savePrefs(); drawList(); });
	$('.cs-tabs').addEventListener('pointerdown', liftStart);
	$('.ct-x').addEventListener('click', () => { $('.cs-cont').hidden = true; });

	root.addEventListener('click', e => {
		const t = e.target;
		if (t.closest('.cs-dlg') || t.closest('.cs-cont')) return;
		if (t.closest('.cs-close')) return win.close();
		if (t.closest('.cs-help')) return help();
		const v = t.closest('[data-view]'); if (v) { prefs.view = v.dataset.view; savePrefs(); drawTop(); $('.cs-list').scrollTop = 0; return drawList(); }
		const f = t.closest('[data-f]'); if (f) {
			F[f.dataset.f] = !F[f.dataset.f];
			f.classList.toggle('on', F[f.dataset.f]);
			if (f.dataset.f === 'own') refreshOwned();
			return drawList();
		}
		if (t.closest('.cs-edit')) { editing = !editing; drawTop(); drawTabs(); return; }
		if (editing) {
			if (t.closest('.cs-az')) return gmCall('lcat az', 'Abas em ordem alfabética.');
			const mn = t.closest('[data-menu]'); if (mn) { const r = mn.getBoundingClientRect(); return catMenu(Number(mn.dataset.menu), r.left, r.bottom + 4); }
			const ic = t.closest('[data-ico]'); if (ic) return pickIcon(cats[Number(ic.dataset.ico)]);
			if (t.closest('[data-newtab]')) return newCat();
			const cb = t.closest('[data-catb]'); if (cb) { const r = cb.getBoundingClientRect(); return itemCatMenu(Number(cb.dataset.catb), r.left, r.bottom + 4); }
		}
		const tb = t.closest('[data-tab]'); if (tb) {
			if (tb.dataset.noClick) { delete tb.dataset.noClick; return; }   // fim de um arraste
			const k = tb.dataset.tab;
			tab = /^\d+$/.test(k) ? Number(k) : k;
			for (const b of $('.cs-tabs').querySelectorAll('[data-tab]')) b.classList.toggle('on', b === tb);
			$('.cs-list').scrollTop = 0;
			return drawList();
		}
		const fv = t.closest('[data-fav]'); if (fv) {
			const id = Number(fv.dataset.fav);
			if (fav.has(id)) fav.delete(id); else fav.add(id);
			ClientData.touch('cash');
			refreshStar(id);
			drawTabs();
			if (tab === 'fav') drawList();
			return;
		}
		const bb = t.closest('[data-buy]'); if (bb) return buyDialog(Number(bb.dataset.buy));
		const ad = t.closest('[data-add]'); if (ad) { const id = Number(ad.dataset.add); cart.set(id, Math.min(999, (cart.get(id) || 0) + 1)); return drawCart(); }
		const ct = t.closest('[data-cont]'); if (ct) return contents(Number(ct.dataset.cont));
		const cq = t.closest('[data-cq] button'); if (cq) {
			const id = Number(cq.parentElement.dataset.cq), k = (cart.get(id) || 0) + Number(cq.dataset.d);
			if (k > 0) cart.set(id, Math.min(999, k)); else cart.delete(id);
			return drawCart();
		}
		if (t.closest('.cs-clear')) { cart.clear(); return drawCart(); }
		if (t.closest('.cs-buyall')) {
			let total = 0;
			for (const [id, k] of cart) total += items.get(id).p * k;
			return dlg('Comprar tudo', `<div class="pad">Comprar <b>${cart.size}</b> item(ns) por <b>${fmt(total)} pontos</b>? Sobram ${fmt(pts - total)}.</div>`,
				[['Cancelar', 'ghost'], ['Comprar', 'pri', () => { if (total > pts || busy) return false; buy([...cart]); }]]);
		}
	});
	root.addEventListener('change', e => {
		const n = e.target.closest('[data-cq]');
		if (!n) return;
		const id = Number(n.dataset.cq), k = parseInt(e.target.value, 10);
		if (k > 0) cart.set(id, Math.min(999, k)); else cart.delete(id);
		drawCart();
	});

	// divisórias: largura das abas e do carrinho (mínimo, sem máximo; se a lista ficaria menor que o mínimo, a janela cresce)
	root.addEventListener('pointerdown', e => {
		const s = e.target.closest?.('.split');
		if (!s) return;
		e.preventDefault();
		s.setPointerCapture?.(e.pointerId);
		const k = s.dataset.split, x0 = e.clientX, w0 = prefs[k], el = $('#CashShopWindow'), win0 = el.offsetWidth;
		const list0 = $('.main').offsetWidth, sign = k === 'tw' ? 1 : -1, sc = win.scale || 1;
		s.classList.add('on');
		const mv = ev => {
			const nw = Math.max(MIN[k], Math.round(w0 + sign * (ev.clientX - x0) / sc));
			prefs[k] = nw;
			$('.cs-body').style.setProperty(`--${k}`, `${nw}px`);
			const grow = (nw - w0) - (list0 - MIN.list);
			el.style.width = `${grow > 0 ? win0 + grow : win0}px`;
		};
		const up = () => {
			s.classList.remove('on');
			removeEventListener('pointermove', mv);
			removeEventListener('pointerup', up);
			prefs.w = el.offsetWidth;
			savePrefs();
		};
		addEventListener('pointermove', mv);
		addEventListener('pointerup', up);
	});
	// redimensionar pelas bordas: só a lista muda (abas e carrinho ficam com a largura deles)
	root.addEventListener('pointerdown', e => {
		const rz = e.target.closest?.('.rz');
		if (!rz) return;
		e.preventDefault();
		rz.setPointerCapture?.(e.pointerId);
		const el = $('#CashShopWindow'), w0 = el.offsetWidth, h0 = el.offsetHeight, x0 = e.clientX, y0 = e.clientY, sc = win.scale || 1;
		const minW = w0 - $('.main').offsetWidth + MIN.list;
		const mv = ev => {
			if (rz.dataset.rz !== 's') el.style.width = `${Math.max(minW, Math.round(w0 + (ev.clientX - x0) / sc))}px`;
			if (rz.dataset.rz !== 'e') el.style.height = `${Math.max(MIN.h, Math.round(h0 + (ev.clientY - y0) / sc))}px`;
		};
		const up = () => {
			removeEventListener('pointermove', mv);
			removeEventListener('pointerup', up);
			prefs.w = el.offsetWidth;
			prefs.h = el.offsetHeight;
			savePrefs();
		};
		addEventListener('pointermove', mv);
		addEventListener('pointerup', up);
	});
	root.addEventListener('dblclick', e => {
		if (!e.target.closest?.('.rz')) return;
		Object.assign(prefs, { w: 1180, h: 720, tw: 210, cw: 290 });
		savePrefs();
		applySize();
	});
};

win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (!$('.cs-dlg').hidden) $('.cs-dlg').hidden = true;
	else if (!$('.cs-cont').hidden) $('.cs-cont').hidden = true;
	else this.close();
	return false;
};

// favoritos (f<id> = 1) e últimas compras (r = ids) na conta
ClientData.bind('cash', {
	owner: () => Number(Session.AID) || 0,
	read: () => {
		const out = {};
		for (const id of fav) out[`f${id}`] = '1';
		if (recent.length) out.r = recent.join(',');
		return out;
	},
	apply(data) {
		fav.clear();
		for (const k of Object.keys(data)) if (/^f\d+$/.test(k)) fav.add(Number(k.slice(1)));
		recent = String(data.r || '').split(',').map(Number).filter(n => n > 0).slice(0, 15);
		if (win.__active) {
			for (const id of new Set([...rowEl.keys(), ...cardEl.keys()])) refreshStar(id);
			drawTabs();
			if (tab === 'fav' || tab === 'recent') drawList(true);
		}
	},
});

globalThis.__cashShopWindow = win;
export default UIManager.addComponent(win);
