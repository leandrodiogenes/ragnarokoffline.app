/**
 * UI/Components/MercadoWindow/MercadoAvisos.js — aviso quando um anúncio seu vende (#777, épico 13).
 *
 * O NPC do Mercado já confere a cada 10 s o que o motor vendeu dos seus anúncios e encheu das suas ordens (`S_Avisos`). Com o dono
 * online ele manda `@@event mercado venda <t,item,qtd,preço,resta>;...` (t = a anúncio, o ordem), uma linha por até 6 vendas;
 * offline, soma num resumo que a janela pede uma vez ao entrar (`fora`). Nada roda a mais: sem pedido novo nem relógio próprio.
 *
 * Aqui: os cartões na Central de notificações (uma venda, várias da mesma rodada com mosaico, ordem cheia, resumo ao entrar), a linha
 * opcional no chat (canal Mercado) e a janela de opções (Esc → Avisos do Mercado). Clicar num cartão abre o Mercado em
 * Gerenciar → Histórico com o que chegou em verde. Prévia aprovada: docs/mercado/notificacao/preview.html.
 * Preferências: localStorage (`Preferences` "MercadoAvisos", entra nas cópias do launcher).
 */
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import Preferences from 'Core/Preferences.js';
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Notify from 'UI/Components/NotifyCenter/NotifyCenter.js';

// ---------------------------------------------------------------- preferências
// Padrões das três decisões da prévia: agrupar por rodada, sem linha no chat, avisa toda venda (mínimo 0).
const DEFAULTS = { venda: true, ordem: true, resumo: true, agrupar: 'rodada', chat: false, minimo: 0, tempo: 7 };
const prefs = Preferences.get('MercadoAvisos', { ...DEFAULTS }, 1.0);
for (const [k, v] of Object.entries(DEFAULTS)) if (prefs[k] === undefined) prefs[k] = v;
const save = () => prefs.save?.();

// ---------------------------------------------------------------- peças do cartão
const CSS = `
.mca-slot{width:52px;height:52px;border-radius:min(8px, var(--ui-r-max, 99px));display:grid;place-items:center;background:var(--ui-tile);border:1px solid var(--ui-line-2);box-sizing:border-box}
/* .nc-t .ic img (56 px) do NotifyCenter vence regra mais fraca: as do ícone levam .nc-t .ic na frente */
.nc-t .ic .mca-slot img{width:24px;height:24px;image-rendering:pixelated;transform:scale(1.5)}
.mca-mosaic{width:52px;height:52px;border-radius:min(8px, var(--ui-r-max, 99px));background:var(--ui-tile);border:1px solid var(--ui-line-2);display:grid;grid-template-columns:24px 24px;grid-template-rows:24px 24px;place-items:center;place-content:center;gap:0;padding:1px;box-sizing:border-box;overflow:hidden}
.nc-t .ic .mca-mosaic img{width:24px;height:24px;image-rendering:pixelated}
.nc-t .ic .mca-mosaic .mais{font:bold calc(var(--ui-fs) - 3px) var(--ui-font);color:var(--ui-tx-2)}
.mca-tx{display:flex;flex-direction:column;min-width:0}
.mca-tx .main{white-space:nowrap}
.mca-z{color:var(--ui-zeny);font-weight:bold;font-variant-numeric:tabular-nums}
.mca-sales{display:flex;flex-direction:column;gap:2px;margin-top:4px;min-width:280px}
.mca-sales .row{display:flex;align-items:center;gap:8px;white-space:nowrap;color:var(--ui-tx)}
.mca-sales .row img{width:24px;height:24px;flex:none;image-rendering:pixelated}
.mca-sales .row .nm{overflow:hidden;text-overflow:ellipsis;max-width:220px}
.mca-sales .row .q{color:var(--ui-tx-2)}
.mca-sales .row .mca-z{margin-left:auto;padding-left:12px;font-weight:normal}
.mca-sales .more{font-size:calc(var(--ui-fs) - 2px);color:var(--ui-tx-2)}
.mca-tg{display:inline-block;margin-left:6px;padding:0 6px;border-radius:9px;font:bold calc(var(--ui-fs) - 3px) var(--ui-font);vertical-align:1px;
 color:var(--ui-ok);border:1px solid color-mix(in srgb, var(--ui-ok) 50%, transparent)}
`;
const EMPTY = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';
const fmt = n => Number(n || 0).toLocaleString('pt-BR');
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const nomes = new Map();
function nome(id) {
	if (!nomes.has(id)) {
		let t = '';
		try { const d = document.createElement('div'); d.innerHTML = DB.getItemName({ ITID: id, IsIdentified: 1 }, { showItemSlots: false, showItemOptions: false }); t = d.textContent; } catch { /* sem nome */ }
		nomes.set(id, t || `Item #${id}`);
	}
	return nomes.get(id);
}
/** Ícone do item num <img> (vazio até o arquivo chegar). */
function icone(id, img = new Image()) {
	img.src = EMPTY;
	const res = DB.getItemInfo(id)?.identifiedResourceName;
	if (res) Client.loadFile(`${DB.INTERFACE_PATH}item/${res}.bmp`, url => { if (url) img.src = url; });
	return img;
}
const slot = id => { const s = el('div', 'mca-slot'); s.append(icone(id)); return s; };
/** Mosaico com os ícones dos itens (até 4; com mais, o 4º quadrinho vira "+N"). */
function mosaico(ids) {
	if (ids.length === 1) return slot(ids[0]);
	const b = el('div', 'mca-mosaic');
	for (const id of ids.length > 4 ? ids.slice(0, 3) : ids) b.append(icone(id));
	if (ids.length > 4) b.append(el('span', 'mais', `+${ids.length - 3}`));
	return b;
}

let abrir = () => {};   // MercadoWindow.verHistorico(desde), entregue pela janela
function cartao(cls, icon, html, desde) {
	Notify.addStyle(CSS);
	Notify.aviso({ icon, cls, body: el('div', 'mca-tx', html), secs: prefs.tempo, click: () => abrir(desde) });
}
function chat(texto) {
	if (!prefs.chat) return;
	try {
		const ChatBox = UIManager.getComponent('ChatBox');
		ChatBox.addText(`[Mercado] ${texto}`, ChatBox.TYPE.BLUE, ChatBox.FILTER.PUBLIC_LOG, undefined, false, { channel: 'market' });
	} catch { /* chat ainda não montado */ }
}

// ---------------------------------------------------------------- vendas da rodada
// O servidor manda uma linha por até 6 vendas: as linhas da mesma rodada chegam juntas e viram um cartão só.
let fila = [], juntando = 0, desdeFila = 0;
function venda(texto) {
	for (const r of String(texto || '').split(';')) {
		const [t, id, q, pr, resta] = r.split(',');
		if ((t === 'a' || t === 'o') && +id > 0 && +q > 0) fila.push({ t, id: +id, q: +q, pr: +pr, resta: +resta });
	}
	if (!desdeFila) desdeFila = Math.floor(Date.now() / 1000) - 15;   // o histórico do servidor tem a hora da venda (até 10 s antes)
	clearTimeout(juntando);
	juntando = setTimeout(mostra, 400);
}
function mostra() {
	const lote = fila, desde = desdeFila;
	fila = []; desdeFila = 0;
	const vendas = [], ordens = new Map();
	for (const x of lote) {
		if (x.t === 'o') { const o = ordens.get(x.id); if (o) { o.q += x.q; o.z += x.q * x.pr; o.resta = x.resta; } else ordens.set(x.id, { ...x, z: x.q * x.pr }); continue; }
		const z = x.q * x.pr;
		chat(`Vendido: ${fmt(x.q)}x ${nome(x.id)} · +${fmt(z)} z${x.resta ? '' : ' (anúncio esgotado)'}`);
		if (z >= prefs.minimo) vendas.push({ ...x, z });
	}
	for (const o of ordens.values()) {
		chat(`Ordem atendida: ${fmt(o.q)}x ${nome(o.id)} chegaram no Armazém do Mercado`);
		if (!prefs.ordem) continue;
		cartao('', slot(o.id), `<b>${o.resta ? 'Ordem de compra: chegaram itens' : 'Ordem de compra atendida'}</b>
			<span class="main">${fmt(o.q)}x ${esc(nome(o.id))} no Armazém do Mercado</span>
			<small>${o.resta ? `Faltam ${fmt(o.resta)} na ordem` : 'A ordem terminou'} · pagou <span class="mca-z">${fmt(o.z)} z</span> (reservado)</small>`, desde);
	}
	if (!prefs.venda || !vendas.length) return;
	if (prefs.agrupar === 'venda' || vendas.length === 1) {
		for (const x of vendas) cartao('rank', slot(x.id),
			`<b>Vendido no Mercado${x.resta ? '' : '<span class="mca-tg">ESGOTOU</span>'}</b>
			<span class="main">${fmt(x.q)}x ${esc(nome(x.id))} · <span class="mca-z">+${fmt(x.z)} z</span></span>
			<small>${x.resta ? `Restam ${fmt(x.resta)} no anúncio` : 'O anúncio acabou e saiu de Meus anúncios'} · zeny no saldo do Mercado</small>`, desde);
		return;
	}
	const total = vendas.reduce((t, x) => t + x.z, 0);
	const linhas = vendas.slice(0, 4).map(x => `<div class="row"><img data-id="${x.id}"><span class="nm">${esc(nome(x.id))}</span><span class="q">${fmt(x.q)}x</span>`
		+ `${x.resta ? '' : '<span class="mca-tg">ESGOTOU</span>'}<span class="mca-z">+${fmt(x.z)} z</span></div>`).join('');
	const body = `<b>${vendas.length} vendas no Mercado · <span class="mca-z">+${fmt(total)} z</span></b>
		<div class="mca-sales">${linhas}${vendas.length > 4 ? `<div class="more">+${vendas.length - 4} item(ns)</div>` : ''}</div>
		<small>Zeny no saldo do Mercado · clique para ver o histórico</small>`;
	Notify.addStyle(CSS);
	const tx = el('div', 'mca-tx', body);
	tx.querySelectorAll('img[data-id]').forEach(img => icone(+img.dataset.id, img));
	Notify.aviso({ icon: mosaico([...new Set(vendas.map(x => x.id))]), cls: 'rank', body: tx, secs: prefs.tempo, click: () => abrir(desde) });
}

/** Resposta do `fora` (ok|vendas|zeny|ordens|ids|desde): o cartão dourado do que aconteceu com você fora do jogo. */
function fora(resp) {
	const p = String(resp || '').split('|');
	if (p[0] !== 'ok' || !prefs.resumo) return;
	const v = +p[1] || 0, z = +p[2] || 0, o = +p[3] || 0;
	if (!v && !o) return;
	const ids = (p[4] || '').split(',').map(Number).filter(n => n > 0);
	const partes = [];
	if (v) partes.push(`${fmt(v)} ${v === 1 ? 'venda' : 'vendas'} · <span class="mca-z">+${fmt(z)} z</span>`);
	if (o) partes.push(`${fmt(o)} ${o === 1 ? 'entrega de ordem' : 'entregas de ordem'}`);
	cartao('fav', ids.length ? mosaico(ids) : '🛒', `<b>Enquanto você estava fora</b><span class="main">${partes.join(' · ')}</span>
		<small>Clique para ver no Mercado (Gerenciar → Histórico)</small>`, (+p[5] || 0) - 15);
}

// ---------------------------------------------------------------- Esc → Avisos do Mercado
const WCSS = `
:host{--ui-mod:#c9a35a}
#MercadoAvisos{width:480px;max-width:calc(100vw - 20px)}
.ma-title{touch-action:none}
.ma-body{display:flex;flex-direction:column;gap:8px}
.ui-row .lab small{display:block}
.ma-tempo{display:flex;align-items:center;gap:8px}
.ma-tempo b{min-width:34px;text-align:right}
`;
const win = new GUIComponent('MercadoAvisos', WCSS);
win.render = () => `<div id="MercadoAvisos" class="ui-win">
<div class="ma-title ui-win-title"><span class="ui-title-text">Avisos do Mercado</span><button class="ma-close ui-titlebtn ui-x" title="Fechar (Esc)">×</button></div>
<div class="ui-win-body ma-body"><div class="ui-card"><h3 class="ui-sec">Quando avisar</h3>
	<div class="ui-row"><div class="lab">Um anúncio meu vendeu<small>cartão verde no topo da tela, com o item e o zeny</small></div><label class="ui-switch"><input type="checkbox" data-k="venda"><i></i></label></div>
	<div class="ui-row"><div class="lab">Uma ordem de compra minha recebeu itens<small>os itens chegam no Armazém do Mercado</small></div><label class="ui-switch"><input type="checkbox" data-k="ordem"><i></i></label></div>
	<div class="ui-row"><div class="lab">Resumo ao entrar no jogo<small>o que vendeu enquanto você estava fora</small></div><label class="ui-switch"><input type="checkbox" data-k="resumo"><i></i></label></div>
	<div class="ui-row"><div class="lab">Também escrever no chat<small>linha no canal Mercado, fica no histórico do chat</small></div><label class="ui-switch"><input type="checkbox" data-k="chat"><i></i></label></div>
</div><div class="ui-card"><h3 class="ui-sec">Como mostrar</h3>
	<div class="ui-row"><div class="lab">Vendas da mesma rodada<small>o servidor confere as vendas a cada 10 s</small></div>
		<label class="ui-select"><select data-k="agrupar"><option value="rodada">Um cartão com todas</option><option value="venda">Um cartão por venda</option></select></label></div>
	<div class="ui-row"><div class="lab">Só avisar venda a partir de<small>0 = toda venda; o zeny entra no saldo do mesmo jeito</small></div>
		<span><input class="ui-input" data-k="minimo" type="number" min="0" step="100" style="width:100px"> z</span></div>
	<div class="ui-row"><div class="lab">Cartão fica na tela<small>o mouse em cima segura o cartão</small></div>
		<span class="ma-tempo"><input class="ui-range" data-k="tempo" type="range" min="3" max="15" step="1"><b class="ma-tv"></b></span></div>
</div><div class="ui-note">A posição dos avisos e quantos aparecem ao mesmo tempo ficam em Esc → Notificações.</div></div>
<div class="ui-win-foot"><button class="ui-btn ghost ma-test">Ver exemplo</button><span class="grow"></span><button class="ui-btn ghost ma-reset">Restaurar o padrão</button></div>
</div>`;
win.needFocus = true;
function sync() {
	const r = win.getRoot();
	for (const i of r.querySelectorAll('[data-k]')) {
		if (i.type === 'checkbox') i.checked = !!prefs[i.dataset.k]; else i.value = prefs[i.dataset.k];
	}
	r.querySelector('.ma-tv').textContent = `${prefs.tempo} s`;
}
win.open = function () { if (!this.__active) this.append(); else this.focus?.(); };
win.close = function () { this.remove(); };
win.init = function () {
	this._host.style.left = `${Math.max(0, (window.innerWidth - 480) / 2)}px`;
	this._host.style.top = '110px';
	this.draggable('.ma-title');
	const r = this.getRoot();
	r.querySelector('.ma-close').addEventListener('click', () => this.close());
	r.querySelector('.ma-reset').addEventListener('click', () => { Object.assign(prefs, DEFAULTS); save(); sync(); });
	r.querySelector('.ma-test').addEventListener('click', () => {
		const ids = [909, 985, 984, 607, 504];
		venda(ids.slice(0, prefs.agrupar === 'venda' ? 2 : 5).map((id, i) => `a,${id},${i + 1},${1000 * (i + 1)},${i ? 10 : 0}`).join(';'));
	});
	r.addEventListener('input', e => {
		const i = e.target;
		if (!i.dataset?.k) return;
		const k = i.dataset.k;
		prefs[k] = i.type === 'checkbox' ? i.checked : i.type === 'number' || i.type === 'range' ? Math.max(0, Math.round(+i.value) || 0) : i.value;
		if (k === 'tempo') { prefs.tempo = Math.min(15, Math.max(3, prefs.tempo)); r.querySelector('.ma-tv').textContent = `${prefs.tempo} s`; }
		save();
	});
	r.addEventListener('change', e => { if (e.target.tagName === 'SELECT') { prefs[e.target.dataset.k] = e.target.value; save(); } });
	for (const i of r.querySelectorAll('input[type="number"]')) i.addEventListener('keydown', e => e.stopPropagation());
};
win.onAppend = function () { sync(); };
win.onKeyDown = function (event) { if (event.key !== 'Escape') return true; this.close(); return false; };
UIManager.addComponent(win);

(globalThis.__escTiles ||= []).push(() => ({
	id: 'mercado-avisos', c: 'item', l: 'Avisos do Mercado', i: 'bag',
	kw: 'mercado venda vendido anuncio aviso notificacao ordem resumo zeny chat',
	note: prefs.venda || prefs.ordem ? 'Ligado' : '', run: () => win.open(),
}));

export default {
	prefs, venda, fora,
	/** A janela do Mercado entrega a função que abre o Histórico (desde = unix: o que chegou depois fica em verde). */
	setAbrir: fn => { abrir = fn; },
	abrirOpcoes: () => win.open(),
};
