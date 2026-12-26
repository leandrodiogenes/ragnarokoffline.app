/**
 * UI/Components/MercadoWindow/MercadoRapido.js — janela "Mercado do item" (épico 65, #1021).
 *
 * Consultar, comprar e vender UM item sem abrir o Mercado Central: preço, últimos anúncios, quem quer comprar, vendas,
 * histórico e os seus negócios; no rodapé, Vender (da mochila) e Ofertar compra. Abre pelo clique direito em qualquer item
 * (Mercado ▸, #1022) ou pelo atalho do hub (sem tecla de padrão).
 *
 *   MercadoRapido.openFor(itemOuId, { aba, acao, origem })
 *     aba    'ofertas' | 'ordens' | 'preco' | 'd30' | 'hist' | 'seus'   (sem aba: a última que o jogador usou)
 *     acao   'vender' | 'comprar'                                          (o modo do rodapé; sem: o último)
 *     origem 'inventory' | 'storage' | 'equipment' | 'cart' | 'album' ... (só para o motivo do Vender desligado)
 *   MercadoRapido.toggle(); MercadoRapido.reabre()   // a MercadoIcon chama reabre() a cada mapa pronto (keepOpen)
 *
 * Peças compartilhadas (mesmo diretório): MercadoApi (fila/leitores), MercadoOfertas (lista viva), MercadoItem (abas do
 * mercado do item, com memória no contexto 'rapido'), MercadoVendaForm e MercadoOrdemForm (rodapé), DocTabs (itens abertos).
 * Memória da janela: Preferences 'MercadoRapido' (aba, modo, tamanho). Prévia aprovada: docs/mercado/rapido/preview.html.
 */
import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import Preferences from 'Core/Preferences.js';
import DB from 'DB/DBManager.js';
import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
import ItemMarks from 'UI/Components/ItemMarks/ItemMarks.js';
import ItemGuard from 'UI/Components/ItemGuard/ItemGuard.js';   // #1282: carta equipada
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import DocTabs from 'UI/Components/UiTheme/DocTabs.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import { item as clientItem, itemIcon } from 'Plugins/Ragnarok/PluginWindows.mjs';
import MarketPrices from 'UI/Components/MarketPrices/MarketPrices.js';
import ItemMenu from 'UI/Components/ItemMenu/ItemMenu.js';
import MercadoApi from './MercadoApi.js';
import MercadoItem, { semana, aparece } from './MercadoItem.js';
import MercadoOfertas, { iconBox, botaoConfirma } from './MercadoOfertas.js';
import MercadoVendaForm, { formCss } from './MercadoVendaForm.js';
import MercadoOrdemForm from './MercadoOrdemForm.js';
import mercadoCss from './MercadoWindow.css?raw';
import css from './MercadoRapido.css?raw';
import html from './MercadoRapido.html?raw';

// O visual é o mesmo da janela grande (uma fonte só): o CSS dela, trocado para esta janela, + o layout próprio + os formulários.
// O shadow DOM da janela isola tudo, então o formCss (.mf-*) entra como está.
const MercadoRapido = new GUIComponent('MercadoRapido', mercadoCss.replaceAll('#MercadoWindow', '#MercadoRapido') + css + formCss);
MercadoRapido.render = () => html;

const prefs = Preferences.get('MercadoRapido', { aba: 'ofertas', modo: 'vender' }, 1.0);
const ABAS = ['ofertas', 'ordens', 'preco', 'd30', 'hist', 'seus'];
const SIZE = { w: 720, h: 640 }, MIN = { w: 640, h: 520 };
const MAX_ABERTOS = 8;

const fmt = n => Number(n || 0).toLocaleString('pt-BR');
const z = n => `${fmt(Math.round(n))} z`;
const pct = v => `${Math.round(v * 100)}%`;
const root = () => MercadoRapido.getRoot();
const $ = s => root()?.querySelector(s);
const $$ = s => [...(root()?.querySelectorAll(s) || [])];
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
const nomeDe = id => clientItem(id)?.name || DB.getItemInfo(id)?.identifiedDisplayName || `Item #${id}`;

function toast(texto, tipo) {
	if (!texto || !['ok', 'error', 'warn'].includes(tipo)) return;   // "Comprando..." e afins: sem aviso
	UiTheme.winToast(MercadoRapido, texto, tipo);
}

// ---------------------------------------------------------------------------- estado
let keepOpen = false;
let abertos = [];          // [{ id, fixo, item, origem }]
let atual = 0;
let dados = null;          // { id, m, ref, meus, ordens }
let vez = 0;
let resizer = null, docs = null, lista = null, venda = null, ordem = null;
let boxOfertas = null;     // a lista de anúncios fica viva fora da tela quando outra aba está aberta

function inventario() {
	try { return UIManager.getComponent('Inventory')?.list || []; } catch (e) { return []; }
}
const naMochila = id => inventario().filter(it => it && it.ITID === id);

/** O item da mochila que o Vender usa: o clicado (se ainda está lá), senão a maior pilha simples, senão o primeiro. */
function alvoVenda(x) {
	const lst = naMochila(x.id);
	if (x.item && x.origem === 'inventory') {
		const mesmo = lst.find(it => it.index === x.item.index);
		if (mesmo) return mesmo;
	}
	const simples = lst.filter(it => !it.RefiningLevel && !it.slot?.card1 && !ItemGuard.hasCard(it) && !ItemMarks.isLocked(it));
	return simples.sort((a, b) => (b.count || 1) - (a.count || 1))[0] || lst[0] || null;
}
function motivoSemVenda(x, it) {
	if (!it) return x.origem === 'equipment' ? `${nomeDe(x.id)} está vestido: desequipe para vender.` : `Você não tem ${nomeDe(x.id)} na mochila.`;
	if (!it.IsIdentified) return 'Identifique o item primeiro.';
	if (it.HireExpireDate) return 'Item alugado não vai ao Mercado.';
	if (ItemMarks.isLocked(it)) return 'Item travado (Alt+clique na mochila destrava).';
	if (ItemGuard.cardLock(it)) return ItemGuard.cardLock(it);
	if (MercadoApi.saleLock() && it.PlaceETCTab > 0) return 'Trava de venda dos Favoritos ligada (botão da aba Fav da mochila).';
	return '';
}

// ---------------------------------------------------------------------------- abrir
function openFor(alvo, { aba, acao, origem } = {}) {
	const id = typeof alvo === 'number' ? alvo : Number(alvo?.ITID);
	if (!id) return;
	if (ABAS.includes(aba)) prefs.aba = aba;
	if (acao === 'vender' || acao === 'comprar') prefs.modo = acao;
	prefs.save?.();
	const item = typeof alvo === 'object' ? alvo : null;
	let x = abertos.find(a => a.id === id);
	if (x) { if (item) { x.item = item; x.origem = origem || x.origem; } }
	else {
		x = { id, fixo: false, item, origem: origem || '' };
		const i = abertos.findIndex(a => !a.fixo);   // a aba provisória dá lugar ao item novo
		if (i >= 0) abertos[i] = x; else abertos.push(x);
		while (abertos.length > MAX_ABERTOS) abertos.splice(abertos.findIndex(a => a.id !== id), 1);
	}
	atual = id;
	keepOpen = true;
	if (!MercadoRapido.__active) MercadoRapido.append();
	else MercadoRapido.focus?.();
	desenhaDocs();
	carrega(id);
}

function desenhaDocs() {
	if (!docs) return;
	docs.set(abertos.map(x => {
		const img = el('img'); img.alt = '';
		itemIcon(x.id).then(u => { if (u) img.src = u; });
		return { key: String(x.id), label: nomeDe(x.id), icon: img, temp: !x.fixo, title: x.fixo ? nomeDe(x.id) : `${nomeDe(x.id)} (clique duplo fixa a aba)` };
	}), String(atual));
}
function fechaItem(id) {
	const i = abertos.findIndex(x => x.id === id);
	if (i < 0) return;
	abertos.splice(i, 1);
	if (atual === id) atual = abertos[Math.min(i, abertos.length - 1)]?.id || 0;
	desenhaDocs();
	carrega(atual);
}

// ---------------------------------------------------------------------------- carregar um item
async function carrega(id) {
	const minha = ++vez;
	const x = abertos.find(a => a.id === id);
	cabecalho(x);
	marcaAbas(); marcaModo();
	root().querySelector('#MercadoRapido').classList.add('carregando');
	$$('.mr-tabs em').forEach(e => { e.textContent = ''; });
	dados = null;
	if (!x) {
		lista.limpa();
		$('.mr-body').innerHTML = '<div class="mw-empty">Clique com o botão direito num item e escolha <b>Mercado ▸</b>.</div>';
		venda.desliga('Abra um item para negociar.'); ordem.desliga('Abra um item para negociar.');
		root().querySelector('#MercadoRapido').classList.remove('carregando');
		return;
	}
	venda.desliga('Carregando o mercado do item…'); ordem.desliga('Carregando o mercado do item…');
	$('.mr-body').innerHTML = '<div class="mw-empty">Carregando o mercado do item…</div>';
	let m = null;
	try { m = await MercadoItem.pedeItem(MercadoApi.request, id, 0); } catch (e) { m = { erro: e.message }; }
	if (minha !== vez) return;
	dados = { id, m, ref: null, meus: null, ordens: [] };
	root().querySelector('#MercadoRapido').classList.remove('carregando');
	numeros(m);
	if (m?.b) $('.mr-tabs [data-t="ordens"] em').textContent = fmt(m.b.length);
	lista.abrir(id).then(() => { if (minha === vez) contaOfertas(); });
	lista.agenda(() => MercadoRapido.__active && atual === id && prefs.aba === 'ofertas');
	corpo();
	const ref = await MercadoApi.refOf(id);
	if (minha !== vez) return;
	dados.ref = ref;
	ordem.set({ id, ref, m: m?.P ? m : null });
	try { dados.meus = await MercadoApi.meus(); dados.meusErro = ''; } catch (e) { dados.meus = null; dados.meusErro = e.message || 'Sem resposta do servidor.'; }
	if (minha !== vez) return;
	saldo(); contaSeus();
	if (prefs.aba === 'seus') corpo();
	await formVenda(minha);
}

/** O Vender: alvo na mochila, motivo quando não dá, ordens dos comerciantes para "Vender na hora". */
async function formVenda(minha = vez) {
	const x = abertos.find(a => a.id === atual);
	if (!x || !dados) return;
	const it = alvoVenda(x), motivo = motivoSemVenda(x, it);
	cabecalho(x);
	if (motivo) { venda.desliga(motivo); return; }
	if (!dados.ordensLidas) {
		try { dados.ordens = await MercadoApi.ordens(); } catch (e) { dados.ordens = []; }
		if (minha !== vez) return;
		dados.ordensLidas = true;
	}
	// #1281: o refino da peça escolhida soma no preço
	let ref = dados.ref;
	if (ref?.P && it.RefiningLevel) {
		const k = `${it.ITID}:${it.RefiningLevel}`;
		if (dados.refRefino?.k !== k) dados.refRefino = { k, ref: await MercadoApi.refOf(it.ITID, it.RefiningLevel) };
		if (minha !== vez) return;
		ref = dados.refRefino.ref || ref;
	}
	venda.set({ item: it, ref, m: dados.m?.P ? dados.m : null, ordens: dados.ordens });
}

function cabecalho(x) {
	const ic = $('.mr-ic');
	ic.textContent = '';
	$('.mr-central').disabled = !x;
	$('.mr-banco').disabled = !x || !globalThis.__banco;
	if (!x) { $('.mr-nome').textContent = 'Nenhum item aberto'; $('.mr-tem').textContent = 'Clique direito num item → Mercado ▸'; return; }
	const icon = iconBox(x.id);
	ic.append(icon);
	ItemTooltip.attach(icon, () => x.item || x.id);
	$('.mr-nome').textContent = nomeDe(x.id);
	const q = naMochila(x.id).reduce((s, it) => s + (it.count || 1), 0);
	$('.mr-tem').textContent = `Na mochila: ${fmt(q)}${x.origem === 'equipment' ? ' · vestido' : ''}`;
}

function numeros(m) {
	const caixa = (i, b, span = '') => {
		const c = $(`.mr-nums [data-n="${i}"]`);
		c.querySelector('b').textContent = b;
		c.querySelector('span').innerHTML = span || '&nbsp;';
		c.title = `${c.querySelector('small').textContent}: ${b}${span ? ` (${c.querySelector('span').textContent})` : ''}`;
	};
	if (!m?.P) { for (let i = 0; i < 6; i++) caixa(i, '—', i ? '' : (m?.erro || 'o mercado não negocia este item')); return; }
	const s = semana(m), v = s.media && s.ant ? s.media / s.ant - 1 : null;
	const asks = m.a || [], bids = m.b || [];
	const qa = asks.reduce((t, a) => t + a[1], 0), qb = bids.reduce((t, b) => t + b[1], 0);
	caixa(0, z(m.P), v == null ? 'sem vendas para comparar' : `<span class="${v >= 0 ? 'up' : 'down'}">${v >= 0 ? '▲' : '▼'} ${pct(Math.abs(v))}</span> na semana`);
	caixa(1, asks.length ? z(asks[0][0]) : 'ninguém', asks.length ? `${fmt(asks.length)} anúncio(s) · ${fmt(qa)} un.` : 'nada à venda');
	caixa(2, bids.length ? z(bids[0][0]) : 'nenhuma', bids.length ? `${fmt(bids.length)} ordem(ns) · ${fmt(qb)} un.` : 'ninguém quer comprar');
	caixa(3, s.q ? fmt(s.q) : 'nenhuma', s.media ? `média ${z(s.media)}` : '');
	caixa(4, z(m.npc), 'venda direta ao NPC');
	caixa(5, aparece(m.lam), `${fmt(Math.round(m.D * 10) / 10)} comerciantes/dia`);
}

function saldo() {
	const r = dados?.meus;
	$('.mr-saldo-m').textContent = r ? z(r.saldo) : '—';
	$('.mr-saldo-z').textContent = r ? z(r.zeny) : '—';
}
const contaOfertas = () => { const e = $('.mr-tabs [data-t="ofertas"] em'); if (e) e.textContent = fmt(lista.resumo().n); };
function seusDoItem() {
	const r = dados?.meus;
	if (!r) return null;
	return { an: r.an.filter(a => a.item.ITID === atual), or: r.or.filter(o => o.id === atual) };
}
function contaSeus() { const s = seusDoItem(); $('.mr-tabs [data-t="seus"] em').textContent = s ? fmt(s.an.length + s.or.length) : ''; }

// ---------------------------------------------------------------------------- abas do conteúdo
function marcaAbas() { $$('.mr-tabs [data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === prefs.aba)); }
function corpo() {
	const body = $('.mr-body');
	ItemTooltip.hide();
	body.textContent = '';
	if (!dados) { body.innerHTML = '<div class="mw-empty">Carregando o mercado do item…</div>'; return; }
	if (prefs.aba === 'ofertas') { body.append(boxOfertas); return; }
	if (prefs.aba === 'seus') { body.append(listaSeus()); return; }
	if (!dados.m?.P) { body.innerHTML = `<div class="mw-empty">${dados.m?.erro || 'O mercado ainda não tem dados deste item.'}</div>`; return; }
	MercadoItem.painel(body, dados.id, { request: MercadoApi.request, janela: $('#MercadoRapido'), embutido: true, aba: prefs.aba, contexto: 'rapido', dados: dados.m });
}

async function relerSeus() {
	const d = dados;
	if (!d) return;
	d.meusErro = '';
	corpo();
	try { d.meus = await MercadoApi.meus(); } catch (e) { d.meusErro = e.message || 'Sem resposta do servidor.'; }
	if (dados !== d || !MercadoRapido.__active) return;
	saldo(); contaSeus(); corpo();
}
function listaSeus() {
	const box = el('div', 'mr-lista mr-seus');
	const s = seusDoItem();
	box.append(Object.assign(el('div', 'mw-ohead'), { innerHTML: '<span></span><span>O quê</span><span>Qtd</span><span>Preço un.</span><span></span>' }));
	if (!s) {
		// #947: a falha do pedido deixava a aba em "Carregando os seus negócios…" para sempre
		const vazio = el('div', 'mw-empty', dados?.meusErro ? 'Não consegui ler os seus negócios. Clique aqui para tentar de novo ↻' : 'Carregando os seus negócios…');
		if (dados?.meusErro) { vazio.style.cursor = 'pointer'; vazio.addEventListener('click', relerSeus); }
		box.append(vazio);
		return box;
	}
	if (!s.an.length && !s.or.length) { box.append(el('div', 'mw-empty', `Nenhum anúncio nem ordem sua de ${nomeDe(atual)}. Use o rodapé para anunciar ou ofertar compra.`)); return box; }
	const m = dados.m?.P ? dados.m : { a: [], b: [] };
	const quando = at => { const h = (Date.now() / 1000 - at) / 3600; return h < 1 ? 'agora há pouco' : h < 24 ? `há ${Math.round(h)} h` : `há ${Math.round(h / 24)} dia(s)`; };
	for (const a of s.an) {
		const frente = (m.a || []).filter(x => x[0] < a.price).length;
		box.append(linhaSeu('🏷', 'Seu anúncio', `${frente ? `${frente} anúncio(s) mais barato(s) na frente` : 'o mais barato: o próximo comerciante leva'} · ${quando(a.at)}`, a.qty, a.price,
			botaoConfirma('Cancelar', () => 'Voltar ao Armazém?', () => cancela(`cancelar ${a.n}`), 'mw-btn'), a.item));
	}
	for (const o of s.or) {
		const acima = (m.b || []).filter(x => x[0] > o.price).length;
		box.append(linhaSeu('🙋', 'Sua ordem de compra', `${acima ? `${acima} ordem(ns) acima da sua` : 'a maior ordem: leva o próximo que aparecer'} · ${quando(o.at)}`, o.qty, o.price,
			botaoConfirma('Cancelar', () => `+${fmt(o.qty * o.price)} z?`, () => cancela(`cancelarordem ${o.n}`), 'mw-btn'), null));
	}
	return box;
}
function linhaSeu(ic, titulo, sub, qtd, preco, botao, item) {
	const row = el('div', 'mw-orow');
	const tipo = el('span', 'mr-tipo', ic);
	const quem = el('span', 'mw-seller', titulo);
	quem.append(el('small', '', sub));
	const buy = el('span', 'mw-buy'); buy.append(botao);
	row.append(tipo, quem, el('span', '', fmt(qtd)), el('span', 'mw-price', `${fmt(preco)} z`), buy);
	if (item) ItemTooltip.attach(quem, () => item);
	return row;
}
async function cancela(linha) {
	const r = await MercadoApi.acao(linha);
	toast(r.text, r.ok ? 'ok' : 'error');
	depois();
}

// ---------------------------------------------------------------------------- depois de uma ação: o que mudou
async function depois() {
	if (!dados) return;
	const id = dados.id, minha = vez;
	try { dados.meus = await MercadoApi.meus(); } catch (e) { /* fica o que tinha */ }
	if (minha !== vez || atual !== id) return;
	saldo(); contaSeus();
	try {
		const m = await MercadoItem.pedeItem(MercadoApi.request, id, 0);
		if (minha !== vez || atual !== id) return;
		dados.m = m; numeros(m);
		if (m?.b) $('.mr-tabs [data-t="ordens"] em').textContent = fmt(m.b.length);
	} catch (e) { /* fica o que tinha */ }
	dados.ordensLidas = false;
	if (prefs.aba !== 'ofertas') corpo();
	ordem.set({ id, ref: dados.ref, m: dados.m?.P ? dados.m : null });
	formVenda(minha);
}

// ---------------------------------------------------------------------------- rodapé: Vender | Ofertar compra
function marcaModo() {
	$$('.mr-modo [data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === prefs.modo));
	$$('.mr-form').forEach(f => f.classList.toggle('off', f.dataset.f !== prefs.modo));
	if (prefs.modo === 'comprar') ordem?.calc(); else lista?.marca(null);   // as linhas que o Comprar agora levaria só no modo compra
}

// ---------------------------------------------------------------------------- mochila mudou: o Vender e o "Na mochila" acompanham
let invHooked = false, invTimer = 0;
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
			if (MercadoRapido.__active && atual) { clearTimeout(invTimer); invTimer = setTimeout(() => { if (!venda.ocupado) formVenda(); }, 250); }
			return r;
		};
	}
	invHooked = true;
}

// ---------------------------------------------------------------------------- componente
MercadoRapido.init = function () {
	this.draggable('.mr-titlebar');
	$('.mr-close').addEventListener('click', () => this.close());
	$('.mr-upd').addEventListener('click', () => { if (atual) { const x = abertos.find(a => a.id === atual); if (x) carrega(atual); } });
	$('.mr-banco').addEventListener('click', () => { if (atual) globalThis.__banco?.open(atual); });
	$('.mr-central').addEventListener('click', () => { if (atual) globalThis.__mercadoWindow?.openItem?.(atual); });
	$$('.mr-tabs [data-t]').forEach(b => b.addEventListener('click', () => {
		prefs.aba = b.dataset.t; prefs.save?.();
		marcaAbas(); corpo();
		if (prefs.aba === 'ofertas' && atual) { lista.vivo(); lista.agenda(() => MercadoRapido.__active && prefs.aba === 'ofertas'); }
	}));
	$$('.mr-modo [data-m]').forEach(b => b.addEventListener('click', () => { prefs.modo = b.dataset.m; prefs.save?.(); marcaModo(); }));
	// lista de anúncios (viva), com cabeçalho; fora da tela quando outra aba está aberta
	boxOfertas = el('div', 'mr-lista mr-ofertas');
	boxOfertas.append(Object.assign(el('div', 'mw-ohead'), { innerHTML: '<span></span><span>Vendedor</span><span>Qtd</span><span>Preço un.</span><span></span>' }));
	const linhas = el('div');
	boxOfertas.append(linhas);
	lista = MercadoOfertas.create(linhas, {
		nome: false,
		mensagem: toast,
		vazio: 'Ninguém vendendo agora. Use Ofertar compra no rodapé: quem dropar vende para a ordem mais alta.',
		aoMudar: () => { contaOfertas(); if (prefs.modo === 'comprar') ordem?.calc(); },
		depoisDeComprar: () => depois(),
		itemInfo: (item, e) => { e.preventDefault(); globalThis.__itemMenu?.showInfo?.(item); },
	});
	venda = MercadoVendaForm.create($('[data-f="vender"]'), { mensagem: toast, depois: () => depois() });
	ordem = MercadoOrdemForm.create($('[data-f="comprar"]'), { lista, mensagem: toast, depois: () => depois() });
	docs = DocTabs.attach($('.mr-docs'), {
		empty: 'Nenhum item aberto. Clique direito num item → Mercado ▸',
		onSelect: k => { atual = +k; desenhaDocs(); carrega(atual); },
		onClose: k => fechaItem(+k),
		onPin: k => { const x = abertos.find(a => a.id === +k); if (x) { x.fixo = true; desenhaDocs(); } },
	});
	resizer = WinResize.attach(MercadoRapido, { box: () => $('#MercadoRapido'), prefs, min: MIN });
	// o jogo não lê as teclas digitadas nos campos
	$$('input').forEach(i => i.addEventListener('keydown', e => e.stopPropagation()));
	// lugar de partida, perto do centro; o WindowPlace põe onde o jogador deixou (por tamanho de tela) quando já tem
	this._host.style.left = `${Math.max(10, Math.round((window.innerWidth - SIZE.w) / 2 + 160))}px`;
	this._host.style.top = `${Math.max(10, Math.round((window.innerHeight - SIZE.h) / 2))}px`;
};
MercadoRapido.onAppend = function () {
	hookInventory();
	resizer?.apply();
	marcaAbas(); marcaModo();
	desenhaDocs();   // quem abre (openFor, toggle, reabre) carrega o item depois do append
};
MercadoRapido.onKeyDown = function (event) {
	if (event.key === 'Escape') { this.close(); return false; }
	return true;
};
MercadoRapido.onRemove = function () {
	ItemTooltip.hide();
	lista?.para();
	clearTimeout(invTimer);
	if (!keepOpen) { dados = null; }
};
MercadoRapido.close = function () { keepOpen = false; this.remove(); };
MercadoRapido.toggle = function () {
	if (this.__active) { this.close(); return; }
	keepOpen = true;
	this.append();
	carrega(atual);
};
/** A cada mapa pronto (MercadoIcon.onAppend): volta se o jogador a deixou aberta antes do teleporte. */
MercadoRapido.reabre = function () {
	if (keepOpen && !this.__active) { this.append(); if (atual) carrega(atual); }
};
MercadoRapido.openFor = openFor;
globalThis.__mercadoRapido = MercadoRapido;

// ---------------------------------------------------------------------------- "Mercado ▸" no clique direito de qualquer item (#1022)
/**
 * Submenu do registro único do ItemMenu: Mochila, Kafra, Equipamento, Carrinho, toda janela com ItemSlot e o Álbum (#1023).
 * O preço do topo vem do cache do MarketPrices (sem pedir nada ao abrir o menu; o que falta é pedido para a próxima vez).
 * Item que o mercado não negocia (preço 0 no cache): a opção fica esmaecida com o motivo.
 */
export function menuMercado(item, where) {
	if (where === 'slot-inerte' || !MercadoApi.ready()) return [];
	const id = Number(item?.ITID ?? item) || 0;
	if (!id) return [];
	const P = MarketPrices.price(id);
	if (P === undefined) MarketPrices.want([id]);
	if (P === 0) return [{ label: 'Mercado', icon: '⚖', disabled: true, hint: 'O Mercado Central não negocia este item' }];
	const objeto = typeof item === 'object' ? item : null;
	const origem = ['inventory', 'storage', 'equipment', 'cart', 'album'].includes(where) ? where : '';
	const x = { id, item: objeto, origem };
	const alvo = alvoVenda(x);
	const semVenda = where === 'equipment' ? 'Desequipe a peça para vender' : motivoSemVenda(x, alvo)
		+ (!alvo && where === 'storage' ? ' Retire da Kafra (ou anuncie da Kafra pelo Mercado Central).' : '');
	const abre = opts => () => openFor(objeto || id, { ...opts, origem });
	return [{
		label: 'Mercado', icon: '⚖', submenu: [
			{ title: P ? `Mercado: ${z(P)}` : 'Mercado' },
			{ label: 'Consultar', icon: '📈', hint: 'Abre o Mercado do item na aba que você usou por último', action: abre({}) },
			{ label: 'Ver ofertas de venda', icon: '🏷', hint: 'Os anúncios mais baratos, com Comprar', action: abre({ aba: 'ofertas', acao: 'comprar' }) },
			{ label: 'Querem comprar', icon: '🙋', hint: 'As ordens de compra dos comerciantes', action: abre({ aba: 'ordens' }) },
			'-',
			{ label: 'Ofertar compra…', icon: '➕', hint: 'Criar ordem de compra ou comprar as ofertas mais baratas', action: abre({ acao: 'comprar' }) },
			{ label: 'Vender…', icon: '🪙', disabled: !!semVenda, hint: semVenda || (where === 'storage' ? 'Vende o que está na mochila' : 'Anunciar ou vender na hora para a melhor ordem'), action: abre({ acao: 'vender' }) },
			'-',
			{ label: 'Abrir no Mercado Central', icon: '↗', hint: 'O detalhe completo do item na janela grande', action: () => globalThis.__mercadoWindow?.openItem?.(id) },
		],
	}];
}
ItemMenu.registrar(menuMercado, { lugar: 'meio', ordem: 20 });

const registrada = UIManager.addComponent(MercadoRapido);
export default registrada;

Hotkeys.register({
	id: 'mercado.item', label: 'Abrir ou fechar o Mercado do item', module: 'Mercado', group: 'itens', default: null,
	when: () => MercadoApi.ready(),
	run: () => MercadoRapido.toggle(),
});
