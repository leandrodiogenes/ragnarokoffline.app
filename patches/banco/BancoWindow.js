/**
 * Janela Banco de itens (épico 82, #1311, #1313). Prévia aprovada: ro-source/docs/banco-itens/preview.html; plano: PLANO.md na mesma pasta.
 * A conta é do servidor (banco.hpp) e o que as outras telas usam fica no Banco.js. Aqui só a tela.
 *
 * - Itens e Visuais são a mesma lista filtrada: itens em linhas, visuais (lugar + desenho, do Armário) em grade. Só o que está à vista existe no DOM.
 * - Ficha: cabeçalho, desenho, caminho e origens têm altura fixa; aba sem conteúdo fica desligada. Nada empurra nada.
 * - Loja de cash (#1853): os filtros Só na loja, Na loja e em outro lugar e Tirados; GM tira e devolve. Ela vai acabar um dia: o filtro diz o que falta ter outra origem.
 * - Marcas ("quero incluir" e "não quero") são da conta, no servidor. Incluir no servidor (GM) é o BancoIncluir.js.
 * - Seleção (#1864): caixinha da linha, Ctrl+clique (um) e Shift+clique (até ali). Ela continua ao mudar a busca; com itens nela, os botões de baixo valem só para eles.
 * - Clique direito (#1865): a linha abre o mesmo menu do ícone. "Origem do item ▸" (GM, BancoOnde.js) entra no menu de todo item do jogo, também fora desta janela.
 * - Maximizar e restaurar: duplo clique no título (WinMax).
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import DB from 'DB/DBManager.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemMenu from 'UI/Components/ItemMenu/ItemMenu.js';
import ItemVisual from 'UI/Components/ItemVisual/ItemVisual.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import Armario, { PLACES } from 'UI/Components/ArmarioWindow/Armario.js';
import CaixasApi from 'UI/Components/CaixasWindow/CaixasApi.js';
import MarketPrices from 'UI/Components/MarketPrices/MarketPrices.js';
import MobTooltip, { mapLabel } from 'UI/Components/Tooltips/MobTooltip.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import ItemEditLive from 'UI/Components/ItemEditor/ItemEditLive.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import WinMax from 'UI/Components/UiTheme/WinMax.js';
import loadRetry, { RETRY_TEXT } from 'UI/Components/UiTheme/LoadRetry.js';
import Banco, { DOT_CSS, STATES, WHY } from './Banco.js';
import { montar as montarIncluir, CSS as INC_CSS } from './BancoIncluir.js';
import { montar as montarOnde } from './BancoOnde.js';
import html from './BancoWindow.html?raw';
import css from './BancoWindow.css?raw';

const win = new GUIComponent('BancoWindow', css + DOT_CSS + INC_CSS);
win.render = () => html;

const icon = new GUIComponent('BancoIcon', ':host{--ui-mod:#5f9fc4;right:3px;top:221px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px}');
icon.render = () => '<button class="ui-hudbtn" title="Banco de itens"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><ellipse cx="10" cy="5.5" rx="7" ry="2.8"/><path d="M3 5.5v6c0 1.5 3 2.8 7 2.8M3 11.5v6c0 1.5 3 2.8 7 2.8M17 5.5v4"/><circle cx="16.5" cy="15" r="4"/><path d="m19.5 18 2.5 2.5"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('BancoWindow', { x: 200, y: 70, w: 0, h: 0, max: false, hotkey: null, mode: 'i', card: 'p', inc: {} }, 1.0);
const save = () => prefs.save?.();

const TYPE = { weapon: 'Arma', armor: 'Equipamento', shadowgear: 'Shadow gear', card: 'Carta', ammo: 'Munição', healing: 'Cura', usable: 'Consumível', delayconsume: 'Consumível', cash: 'Consumível', petegg: 'Ovo de pet', petarmor: 'Equipamento de pet', etc: 'Material e outros' };
const LOCS = [['Head_Top', 'Cabeça, topo'], ['Head_Mid', 'Cabeça, meio'], ['Head_Low', 'Cabeça, baixo'], ['Garment', 'Capa'], ['Armor', 'Armadura'], ['Right_Hand', 'Arma'], ['Left_Hand', 'Escudo'], ['Shoes', 'Calçado'], ['Right_Accessory', 'Acessório direito'], ['Left_Accessory', 'Acessório esquerdo']];
/** Abas da ficha: chave, nome e as listas da resposta `item` do servidor. */
const WAYS = [['mob', 'Monstros', ['any', 'mob', 'map']], ['own', 'Caixas nossas', ['own']], ['box', 'Caixas do jogo', ['box']], ['cash', 'Loja de cash', ['cash']], ['shop', 'Lojas de NPC', ['shop']],
	['swap', 'Trocas e fabricação', ['swap']], ['npc', 'NPC, quest, evento', ['npc']], ['mer', 'Mercado', []], ['in', 'O que vem nela', []]];
const WAY_OF = { mob: 'mob', map: 'mob', any: 'mob', own: 'own', box: 'box', cash: 'cash', shop: 'shop', barter: 'swap', synth: 'swap', craft: 'swap', hunt: 'npc', ach: 'npc', npc: 'npc' };
const MARKS = ['', 'Quero incluir', 'Não quero'];
const ROW = 46, MAX = 300;
/** Cards de Visuais: passo da grade, tela do desenho e ampliação máxima (o que não cabe encolhe). P = desenho em tamanho de jogo. */
const CARD = { p: { w: 96, h: 110, cw: 80, ch: 84, max: 1 }, m: { w: 176, h: 194, cw: 160, ch: 168, max: 3 }, g: { w: 256, h: 278, cw: 240, ch: 252, max: 4 } };
const card = () => CARD[prefs.card] || CARD.p;

let keepOpen = false, resizer = null, maxer = null, keyControl = null, failed = '', epoch = 0;
const S = { q: '', type: '', loc: '', from: '', why: '', mark: '', st: '', made: false, miss: false };   // filtros
let list = [], cur = 0, curLook = '', way = '', hist = [], at = -1;
let page = null, contents = null;       // resposta do `item` e do `dentro` do item aberto; null = esperando
let cat = null;                         // visuais do Armário: chave -> { key, p, v, ids }
let info = new Map();                   // id -> { name, type, locs, cost }
let live = new Map(), nodes = '';        // linha ou quadro no DOM, por posição
const sel = new Set();                  // IDs selecionados; num visual entra um item dele
let ancora = null;                      // de onde o Shift+clique conta
let onde = null;                        // pôr e tirar dos lugares do servidor (BancoOnde.js)
let incluir = null, tipos = null;        // janela de incluir; contagem por tipo da lista de agora

const root = () => win.getRoot();
const $ = s => root().querySelector(s);
const $$ = s => [...root().querySelectorAll(s)];
const fmt = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const count = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many}`;
const set = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };
const toast = (text, kind = 'ok', acao = null) => UiTheme.winToast(win, text, kind, 0, acao);
const visual = () => prefs.mode === 'v';
const retry = text => (/^Sem resposta/.test(text) ? RETRY_TEXT : `${text} Clique aqui para tentar de novo ↻`);

// ---------------------------------------------------------------- dados do item
function infoOf(id) {
	let i = info.get(id);
	if (!i) {
		const m = ItemMeta.get(id), locs = m?.loc || [];
		i = { name: Banco.name(id), type: String(m?.type || 'etc').toLowerCase(), locs: new Set(locs.map(l => l.replace(/^Costume_/, ''))), cost: locs.some(l => l.startsWith('Costume_')), lv: m?.elvMin || 0 };
		i.key = fold(i.name);
		info.set(id, i);
	}
	return i;
}
const typeName = i => (i.cost ? 'Costume' : TYPE[i.type] || TYPE.etc);
/** Os tipos do filtro em que o item entra: os grupos (eq = arma, armadura e shadow; cos = tudo o que é visual), caixa e o dele. */
function tiposDe(id, i) {
	const t = [typeName(i)], fx = i.type === 'card' && !!ItemMeta.hatEffect(id);
	if (i.cost || fx) t.push('cos');
	else if (i.type === 'weapon' || i.type === 'armor' || i.type === 'shadowgear') t.push('eq');
	if (Banco.isBox(id)) t.push('box');
	return t;
}
const LOJA = { so: 'só na loja de cash', tb: 'na loja e em outro lugar', dep: 'depende de algo da loja de cash' };
const lookKey = id => { const l = Armario.look(id); return l && cat?.has(l.key) ? l.key : ''; };
const stateOf = l => Math.min(...l.ids.map(Banco.state));
/** Itens de um visual, os que dá para conseguir primeiro. */
const sorted = ids => [...ids].sort((a, b) => Banco.state(a) - Banco.state(b) || a - b);
function whyOfLook(l, s) {
	let best = '', rank = 99;
	for (const id of l.ids) if (Banco.state(id) === s) { const c = Banco.why(id)?.code, r = Banco.codeRank(c); if (r < rank) { rank = r; best = c; } }
	return best;
}

// ---------------------------------------------------------------- filtro
function okItem(id, inLook) {   // inLook: lugar e motivo já foram vistos no visual inteiro
	const i = infoOf(id);
	if (S.q && !i.key.includes(S.q) && String(id) !== S.q) return false;
	if (S.made && !Banco.created(id)) return false;
	if (!inLook && S.loc && !i.locs.has(S.loc)) return false;
	if (S.mark && (S.mark === 'none' ? Banco.mark(id) !== 0 : Banco.mark(id) !== +S.mark)) return false;
	if (S.from === 'only' ? !Banco.why(id)?.via : S.from === 'so' || S.from === 'tb' || S.from === 'dep' ? Banco.loja(id) !== S.from : S.from === 'fora' ? !Banco.tirado(id) : S.from && !Banco.from(id, S.from)) return false;
	if (!inLook && S.why && Banco.why(id)?.code !== S.why) return false;
	if (!S.type && !tipos) return true;
	const t = tiposDe(id, i);   // o tipo é o último: a contagem de cada um é com os outros filtros
	if (tipos && (S.st === '' || Banco.state(id) === +S.st)) for (const k of t) tipos.set(k, (tipos.get(k) || 0) + 1);
	return !S.type || t.includes(S.type);
}
function run(keep) {
	const n = [0, 0, 0], v = visual();
	let base = [];
	tipos = v ? null : new Map();
	if (Banco.ready()) {
		if (v) {
			const loc = S.loc && PLACES.find(p => p.loc === S.loc);
			for (const l of cat?.values() || []) {
				if (S.loc && l.p !== loc?.id) continue;
				if (S.miss && Armario.data?.have.has(l.key)) continue;
				const s = stateOf(l);
				if (S.why && (s < 1 || whyOfLook(l, s) !== S.why)) continue;
				if (!l.ids.some(id => okItem(id, true))) continue;
				n[s]++; base.push([l, s]);
			}
			base.sort((a, b) => a[1] - b[1] || a[0].p - b[0].p || a[0].v - b[0].v);
		} else {
			for (const id of ItemMeta.ids()) if (okItem(id)) { const s = Banco.state(id); n[s]++; base.push([id, s]); }
			base.sort((a, b) => (S.q ? infoOf(b[0]).key.startsWith(S.q) - infoOf(a[0]).key.startsWith(S.q) : 0) || a[1] - b[1] || a[0] - b[0]);
		}
	}
	const total = base.length;
	if (S.st !== '') base = base.filter(x => x[1] === +S.st);
	list = base.map(x => x[0]);
	if (!v && S.type === 'box' && !S.q && (S.st === '1' || S.st === '2' || S.why)) {   // as que mais destravam primeiro
		const gain = new Map(list.map(id => { const u = Banco.unlock(id); return [id, [looksIn(u), u.length]]; }));
		list.sort((a, b) => gain.get(b)[0] - gain.get(a)[0] || gain.get(b)[1] - gain.get(a)[1] || a - b);
	}
	$$('.bi-chips [data-st]').forEach(c => { const s = c.dataset.st; c.classList.toggle('on', s === S.st); set(c.querySelector('.n'), fmt(s === '' ? total : n[s])); });
	set($('.bi-count'), v ? count(list.length, 'visual na lista', 'visuais na lista') : count(list.length, 'item na lista', 'itens na lista'));
	for (const o of $('[data-f="type"]').options) { const t = o.dataset.t + (tipos && o.value ? ` (${fmt(tipos.get(o.value) || 0)})` : ''); if (o.textContent !== t) o.textContent = t; }
	tipos = null;
	drawSel();
	if (!keep) $('.bi-list').scrollTop = 0;
	live.forEach(x => x.remove()); live.clear();
	paint();
}
const looksIn = ids => { const k = new Set(); for (const id of ids) { const l = Armario.look(id); if (l && cat?.has(l.key) && stateOf(cat.get(l.key)) > 0) k.add(l.key); } return k.size; };
function gainText(id) {
	const u = Banco.unlock(id);
	if (!u.length) return '';
	const v = looksIn(u);
	return `destrava ${count(u.length, 'item', 'itens')}${v ? ` e ${count(v, 'visual', 'visuais')}` : ''}`;
}

// ---------------------------------------------------------------- seleção
const doVisual = l => l.ids.find(id => infoOf(id).cost) || l.ids[0];
const marcado = x => (x.ids ? x.ids.some(id => sel.has(id)) : sel.has(x));
function seleciona(x, on) { if (!x.ids) sel[on ? 'add' : 'delete'](x); else if (!on) x.ids.forEach(id => sel.delete(id)); else if (!marcado(x)) sel.add(doVisual(x)); }
/** Clique na caixinha, Ctrl+clique ou Shift+clique: o trecho entre a âncora e o clicado fica como o clicado ficou. */
function clicaSel(i, shift) {
	const on = !marcado(list[i]), de = shift ? list.indexOf(ancora) : -1;
	for (let n = Math.min(i, de < 0 ? i : de); n <= Math.max(i, de); n++) seleciona(list[n], on);
	ancora = list[i];
	paint(); drawSel();
}
/** A barra da seleção e os botões do rodapé: nada aparece nem some, só muda o texto e o que está ligado. */
function drawSel() {
	const n = sel.size, v = visual(), dentro = n ? list.reduce((s, x) => s + marcado(x), 0) : 0, some = n > 0 || list.length > 0, all = $('.bi-all input');
	const fora = n ? n - (v ? list.reduce((s, l) => s + l.ids.filter(id => sel.has(id)).length, 0) : dentro) : 0;
	$('.bi-selbar').classList.toggle('on', n > 0);
	all.checked = dentro > 0 && dentro === list.length; all.indeterminate = dentro > 0 && dentro < list.length;
	$('.bi-all').classList.toggle('off', !list.length);
	set($('.bi-nsel'), n ? `${count(n, 'selecionado', 'selecionados')}${fora ? `, ${fmt(fora)} fora desta lista` : ''}` : 'Nenhum selecionado');
	$('.bi-clear').disabled = !n;
	$('.bi-markall').disabled = $('.bi-copyall').disabled = !some;
	set($('.bi-markall'), n ? `Marcar ${fmt(n)}…` : 'Marcar os da lista…');
	set($('.bi-copyall'), n ? `Copiar IDs (${fmt(n)})` : 'Copiar os IDs');
	const verbo = S.from === 'tb' || S.from === 'fora' ? S.from : '', alvo = n && verbo ? daLoja().length : n;
	const can = Banco.isGM() && some && (n ? alvo > 0 : S.st === '1' || S.st === '2' || !!S.why || S.mark === '1' || ['so', 'dep', 'tb', 'fora'].includes(S.from));
	const quem = n ? fmt(alvo) : 'os da lista', b = $('.bi-putall');
	b.disabled = !can;
	set(b, verbo === 'tb' ? `Tirar ${quem} da loja…` : verbo ? `Devolver ${quem} à loja…` : `Incluir ${quem} no servidor…`);
	b.title = !Banco.isGM() ? 'Só GM' : n ? 'Vale só para os selecionados' : can ? 'Vale para todos os itens da lista' : 'Selecione itens, ou filtre por um grupo que não dá, por um motivo, por Só na loja de cash ou por Quero incluir';
}

// ---------------------------------------------------------------- lista
const slotOpts = { count: 0, badges: false };
/** Põe o ícone padrão do jogo (tooltip e clique direito) nos lugares marcados. */
function fillSlots(box) { for (const s of box.querySelectorAll('[data-slot]')) { if (!s.__filled) { s.__filled = true; ItemSlot.fill(s, +s.dataset.slot, slotOpts); } } }
const SEL = '<span class="ui-check bi-sel" title="Selecionar (Shift: até aqui)"><input type="checkbox" tabindex="-1"><i></i></span>';
const slot = (id, extra = '') => `<span class="bi-slot" data-slot="${id}" ${extra}></span>`;
function rowNode(id) {
	const n = document.createElement('div'), i = infoOf(id), l = Banco.line(id), s = Banco.state(id), st = Banco.editState(id), gain = S.type === 'box' && s > 0 ? gainText(id) : '', m = Banco.mark(id);
	n.className = 'bi-row';
	n.dataset.id = id;
	const kind = st === 2 ? 'desativado · ' : st === 0 ? 'rascunho · ' : Banco.created(id) ? 'criado · ' : '';
	n.innerHTML = `${SEL}${slot(id)}<span><span class="cut">${esc(i.name)}</span><small class="cut sm"><span class="bi-cp" data-cp="${id}" title="Copiar o ID">#${id}</span> · ${kind}${typeName(i)}</small></span><span><span class="cut bi-from">${esc(l[0])}</span><small class="cut sm">${gain ? `<b>${gain}</b>` : esc(l[1]) || '&nbsp;'}</small></span><span class="bi-mk m${m}" title="${MARKS[m]}">${m === 1 ? '★' : m === 2 ? '–' : ''}</span>${Banco.dot(s)}`;
	fillSlots(n);
	return n;
}
function tileNode(l) {
	const n = document.createElement('div'), ids = sorted(l.ids);
	n.className = 'bi-tile';
	n.dataset.look = l.key;
	n.title = `${infoOf(ids[0]).name}: ${PLACES[l.p].name}, ${count(ids.length, 'item', 'itens')}`;
	n.innerHTML = `<canvas width="${card().cw}" height="${card().ch}"></canvas>${Armario.data?.have.has(l.key) ? '<span class="ui-tag info">tenho</span>' : ''}${Banco.dot(stateOf(l))}${SEL}`;
	n.__look = l;
	return n;
}
let drawing = 0;
/** Os desenhos esperam a rolagem parar: cada um carrega um personagem. */
function drawTiles() {
	clearTimeout(drawing);
	drawing = setTimeout(() => {
		if (!win.__active) return;
		const box = $('.bi-list').getBoundingClientRect();
		for (const n of live.values()) {
			if (!n.__look || n.__drawn) continue;
			const r = n.getBoundingClientRect();
			if (r.bottom < box.top || r.top > box.bottom) continue;
			n.__drawn = true;
			ItemVisual.thumb(n.__look.ids[0], n.firstChild, { view: n.__look.v, focus: true, max: card().max });
		}
	}, 90);
}
function paint() {
	const box = $('.bi-list'), v = visual(), width = box.clientWidth || 600, cols = v ? Math.max(1, Math.floor((width - 6) / card().w)) : 1, w = (width - 6) / cols, h = v ? card().h : ROW, key = v ? `${cols}${prefs.card}` : 'i';
	const rows = Math.ceil(list.length / cols), a = Math.max(0, Math.floor(box.scrollTop / h) - 3) * cols, z = Math.min(list.length, (Math.ceil((box.scrollTop + box.clientHeight) / h) + 3) * cols);
	const pad = $('.bi-pad');
	pad.style.minHeight = `${rows * h + (v ? 6 : 0)}px`;   // minHeight: o ajuste à tela do jogo só mexe em height
	if (nodes !== key) { live.forEach(x => x.remove()); live.clear(); nodes = key; }
	for (const [i, n] of live) if (i < a || i >= z) { n.remove(); live.delete(i); }
	for (let i = a; i < z; i++) {
		let n = live.get(i);
		if (!n) { n = v ? tileNode(list[i]) : rowNode(list[i]); live.set(i, n); pad.append(n); }
		const top = `${Math.floor(i / cols) * h + (v ? 6 : 0)}px`;
		if (n.style.top !== top) n.style.top = top;
		if (v) { n.style.left = `${6 + (i % cols) * w}px`; n.style.width = `${w - 6}px`; n.style.height = `${h - 6}px`; }
		n.classList.toggle('on', v ? list[i].key === curLook : list[i] === cur);
		const m = marcado(list[i]);
		n.classList.toggle('sel', m);
		n.querySelector('.bi-sel input').checked = m;
	}
	const none = failed ? `<div class="ui-empty bi-retry">${esc(retry(failed))}</div>` : !Banco.ready() || (v && !cat) ? '<div class="ui-empty">Lendo do servidor…</div>' : list.length ? '' : '<div class="ui-empty">Nada com esses filtros.</div>';
	if ($('.bi-none').innerHTML !== none) $('.bi-none').innerHTML = none;
	if (v) drawTiles();
}

// ---------------------------------------------------------------- ficha
function show(id, { push = true, tab = '' } = {}) {
	id = Number(id);
	if (!id) return;
	if (push && id !== cur) { hist = hist.slice(0, at + 1); hist.push(id); at = hist.length - 1; }
	const other = id !== cur;
	cur = id;
	curLook = lookKey(id);
	if (other || tab) way = tab;
	fetchPage(other);
}
/** O que o servidor sabe do item. A ficha aparece na hora; a tabela espera com o lugar reservado. */
async function fetchPage(fresh = true) {
	const mine = ++epoch, id = cur;
	if (fresh) { page = null; contents = null; }
	drawCard();
	paint();
	if (!id || !Banco.ready()) return;
	try {
		const [p, c] = await Promise.all([Banco.detail(id), Banco.isBox(id) ? Banco.inside(id) : []]);
		if (mine !== epoch) return;
		page = p; contents = c;
	} catch (error) {
		if (mine !== epoch) return;
		page = { error: error.message }; contents = [];
	}
	drawWays();
}
const rowsOf = w => (w === 'in' ? contents || [] : w === 'mer' ? (MarketPrices.price(cur) ? [1] : []) : (WAYS.find(x => x[0] === w)?.[2] || []).flatMap(k => (page?.[k] || []).map(r => [k, ...r])));
function pickWay() {   // a aba do melhor caminho; senão, a primeira que tem algo
	const b = Banco.data?.best.get(cur), first = b && WAY_OF[b.k];
	const w = first && rowsOf(first).length ? first : Banco.state(cur) === 1 && rowsOf('npc').length ? 'npc' : WAYS.map(x => x[0]).find(x => rowsOf(x).length);
	return w || '';
}
const step = s => `<span class="bi-step" ${s.id ? `data-go="${s.id}"` : ''} title="${esc(s.title)}: ${esc(s.sub)}">${s.id ? slot(s.id) : ''}<span><b class="cut">${esc(s.title)}</b><span class="cut sm">${esc(s.sub) || '&nbsp;'}</span></span></span>`;
const ARR = '<span class="bi-arr">›</span>';
function pathHtml(id) {
	const s = Banco.state(id), lj = Banco.loja(id), gm = Banco.isGM() && s >= 0;
	// Incluir fica sempre: o mesmo item pode ter várias origens (#1864). Embaixo, a loja de cash; sem nada a fazer nela, desligado.
	const lb = lj === 'dep' ? ['data-raiz', 'Ver de que depende'] : lj ? ['data-fora', 'Tirar da loja'] : Banco.tirado(id) ? ['data-volta', 'Devolver à loja'] : null;
	const put = gm ? `<span class="grow"></span><span class="bi-gm"><button class="ui-btn sm" data-put="${id}">${s ? 'Incluir no servidor…' : 'Dar outra origem…'}</button><button class="ui-btn sm" ${lb ? `${lb[0]}="${id}"` : 'disabled'} ${lj === 'dep' ? 'title="Este item não está na loja: ele pede algo que só ela dá. Vai até esse item"' : lj === 'so' ? 'title="Só a loja de cash dá este item: sem ela, ele fica sem caminho"' : lb ? '' : 'title="Este item não está na loja de cash"'}>${lb ? lb[1] : 'Fora da loja'}</button></span>` : '';
	if (s < 0) return '<span class="ui-sk" style="width:60%"></span>';
	const l = Banco.chain(id), room = put ? 2 : 3;
	if (!l.length) return `<span class="k">${s ? 'Por que não dá' : 'Melhor caminho'}</span><span class="ui-dim">${s ? (Banco.why(id)?.code === 'deact' ? 'O item está desativado no Editor de itens.' : 'Nenhum monstro, caixa, loja ou NPC do servidor entrega este item.') : 'Dá para conseguir.'}</span>${put}`;
	const few = l.length > room ? (room === 2 ? [l[0], { id: 0, title: `mais ${l.length - 1}`, sub: 'caixas no meio' }] : [l[0], { id: 0, title: `mais ${l.length - 2}`, sub: 'caixas no meio' }, l.at(-1)]) : l;
	return `<span class="k">${s === 0 ? 'Melhor caminho' : s === 1 ? 'Só assim' : 'Por que não dá'}</span>${few.map(step).join(ARR)}${ARR}${slot(id)}${put}`;
}
function drawCard() {
	const box = $('.bi-card');
	if (!cur) { box.innerHTML = '<div class="ui-empty" style="margin:auto">Escolha um item na lista.</div>'; return; }
	const id = cur, i = infoOf(id), s = Banco.state(id), look = curLook && cat?.get(curLook), st = Banco.editState(id), m = Banco.mark(id);
	const place = LOCS.filter(([k]) => i.locs.has(k)).map(x => x[1]), gain = s > 0 ? gainText(id) : '';
	const sub = [...(Banco.loja(id) ? [LOJA[Banco.loja(id)]] : []), ...(st === 2 ? ['criado, desativado'] : st === 0 ? ['rascunho'] : Banco.created(id) ? ['criado por você'] : []), typeName(i), ...(place.length ? [place[0] + (place.length > 1 ? ` e mais ${place.length - 1}` : '')] : []), ...(i.lv ? [`nível ${i.lv}`] : []), ...(gain ? [gain] : [])].join(' · ');
	const scroll = box.querySelector('.bi-strip')?.scrollLeft || 0, same = look && box.querySelector('.bi-look')?.dataset.key === look.key && box.querySelector('.bi-look canvas');
	const have = look && Armario.data?.have.has(look.key);
	box.innerHTML = `<div class="bi-head"><button class="ui-iconbtn" data-hist="-1" title="Voltar" ${at > 0 ? '' : 'disabled'}>‹</button><button class="ui-iconbtn" data-hist="1" title="Avançar" ${at < hist.length - 1 ? '' : 'disabled'}>›</button>
${slot(id)}<span class="t"><b class="cut">${esc(i.name)}</b><span class="ui-dim cut" title="${esc(sub)}"><span class="bi-cp" data-cp="${id}" title="Copiar o ID">#${id}</span> · ${esc(sub)}</span></span>
<span class="ui-seg" title="Sua avaliação deste item; dá para filtrar a lista por ela"><button data-mark="1" class="${m === 1 ? 'on' : ''}">Quero incluir</button><button data-mark="2" class="${m === 2 ? 'on' : ''}">Não quero</button></span></div>
<div class="bi-look" data-key="${look ? look.key : ''}"><span class="av"></span><div>${look ? `<div class="cut">${look.ids.length === 1 ? 'Só este item tem este desenho' : `<b>${fmt(look.ids.length)} itens</b> com este desenho`} <span class="ui-muted">· ${PLACES[look.p].name}${have ? ' · já no Armário' : ''}</span></div><div class="bi-strip">${sorted(look.ids).map(x => `<span class="bi-slot ${x === id ? 'on' : ''}" data-slot="${x}" data-same="${x}">${Banco.dot(Banco.state(x))}</span>`).join('')}</div>` : '<span class="ui-muted">Este item não muda o desenho do personagem.</span>'}</div>
<div class="bi-acts"><button class="ui-btn sm" data-try ${look ? '' : 'disabled'}>Provar no Armário</button><button class="ui-btn sm" data-market="${id}">Mercado do item</button></div></div>
<div class="bi-best s${s}">${pathHtml(id)}</div>
<div class="bi-ways"><div class="ui-tabs vert">${WAYS.map(([w, t]) => `<button data-way="${w}" disabled>${t}<span class="c">…</span></button>`).join('')}</div><div class="ui-panel bi-pane"></div></div>`;
	if (look) {
		let canvas = same;
		if (!canvas) { canvas = document.createElement('canvas'); canvas.width = 80; canvas.height = 84; }
		box.querySelector('.av').append(canvas);
		if (!same) ItemVisual.thumb(look.ids[0], canvas, { view: look.v, focus: true, max: 1 });
		box.querySelector('.bi-strip').scrollLeft = scroll;
	}
	fillSlots(box);
	drawWays();
}
const bare = h => String(h || '').replace(/<[^>]*>/g, '').trim();   // o texto inteiro no title, para o que a coluna cortar
const two = (a, b) => `<span class="cut" title="${bare(a)}">${a}</span><span class="cut sm" title="${bare(b)}">${b || '&nbsp;'}</span>`;
const itemCell = id => `<span class="bi-it">${slot(id)}<span><span class="cut nm">${esc(infoOf(id).name)}</span><span class="cut sm">#${id}</span></span></span>`;
const atlas = map => `<button class="ui-btn sm" data-map="${esc(map || '')}" ${map ? '' : 'disabled'} title="Abre o Atlas neste mapa">Atlas</button>`;
const chance = ppm => (ppm === -2 ? '<span class="ui-muted" title="A caixa tem um sorteio próprio, que o servidor não sabe ler">sem dado</span>' : ppm === -3 ? two('pela classe', 'e pelo nível') : ppm === -1 ? 'você escolhe'
	: two(Banco.chance(ppm), ppm > 0 ? `${(ppm / 1e4).toLocaleString('pt-BR', { maximumSignificantDigits: 2 })}%` : ''));
const table = (cols, body) => `<table class="ui-table"><colgroup>${cols.map(c => `<col style="width:${c[1]}">`).join('')}</colgroup><thead><tr>${cols.map(c => `<th class="${c[2] || ''}">${c[0]}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`;
const needs = (l, max = 6) => `<span class="bi-need">${l.slice(0, max).map(([id, q]) => `<span class="bi-slot" data-slot="${id}" data-go="${id}">${q > 1 ? `<span class="q">${fmt(q)}</span>` : ''}${Banco.dot(Banco.state(id))}</span>`).join('')}${l.length > max ? `<span class="ui-muted" title="${esc(l.slice(max).map(x => infoOf(x[0]).name).join(', '))}">+${l.length - max}</span>` : ''}</span>`;
const TAG = { hunt: ['ok', 'Caçadas'], ach: ['ok', 'Conquista'], npc: ['info', 'Só pede itens'], quest: ['warn', 'Quest'], qdrop: ['warn', 'Quest'], event: ['warn', 'Evento'], inst: ['warn', 'Instância'] };
const VIEW = {
	mob: [[['Monstro', '34%'], ['Onde nasce', 'auto'], ['Chance', '96px', 'r'], ['', '74px']], ([k, ...r]) => {
		if (k === 'any') return `<tr><td>${two('Qualquer monstro', 'dentro da faixa de nível da caixa')}</td><td>${two('Todos os mapas')}</td><td class="r">${chance(r[0])}</td><td></td></tr>`;
		if (k === 'map') return `<tr><td>${two('Qualquer monstro', 'deste mapa')}</td><td>${two(esc(mapLabel(r[0])), esc(r[0]))}</td><td class="r">${chance(r[1])}</td><td>${atlas(r[0])}</td></tr>`;
		const [id, name, lv, mvp, ppm, how, maps, n, by] = r, m = maps[0];
		const where = how === 1 ? two('Só em instância', 'ou invocado por script') : how === 2 ? two('Não nasce hoje', 'em nenhum mapa') : m ? two(esc(mapLabel(m[0])), `${fmt(m[1])} no mapa${n > 1 ? `, +${count(n - 1, 'mapa', 'mapas')}` : ''}`) : two(`Chamado por ${esc(by || 'outro monstro')}`);
		return `<tr class="${how === 1 || how === 2 ? 'far' : ''}" data-mob="${id}"><td>${two(esc(name) + (mvp ? ' <span class="ui-tag warn">MVP</span>' : ''), `nível ${lv}`)}</td><td>${where}</td><td class="r">${chance(ppm)}</td><td>${atlas(how === 0 && m ? m[0] : '')}</td></tr>`;
	}],
	own: [[['Caixa', 'auto'], ['A caixa cai', '34%'], ['Ao abrir', '112px', 'r']], ([, , box, ppm, kill, n]) => `<tr class="${Banco.state(box) === 2 ? 'far' : ''}" data-go="${box}"><td>${itemCell(box)}</td><td>${two(kill > 0 ? `${Banco.chance(kill)} por abate` : 'Não cai sozinha', count(n, 'item na lista', 'itens na lista'))}</td><td class="r">${chance(ppm)}</td></tr>`],
	box: [[['Caixa', 'auto'], ['E a caixa?', '38%'], ['Ao abrir', '112px', 'r']], ([, box, ppm]) => { const s = Banco.state(box), l = Banco.line(box); return `<tr class="${s === 2 ? 'far' : ''}" data-go="${box}"><td>${itemCell(box)}</td><td><span class="bi-it">${Banco.dot(s)}<span>${two(esc(l[0]), esc(l[1]))}</span></span></td><td class="r">${chance(ppm)}</td></tr>`; }],
	cash: [[['Onde', 'auto'], ['Preço', '30%', 'r'], ['', '118px']], ([, price, c]) => { let name = ''; try { name = decodeURIComponent(c); } catch { /* nome estragado */ } return `<tr><td>${two('Loja de cash', esc(name || 'Sem aba'))}</td><td class="r">${fmt(price)} pontos</td><td><button class="ui-btn sm" data-cash>Abrir a loja</button></td></tr>`; }],
	shop: [[['NPC', '30%'], ['Lugar', 'auto'], ['Preço', '108px', 'r'], ['', '74px']], ([, name, map, x, y, price, coin]) => `<tr><td>${two(esc(name || 'Loja'))}</td><td>${map ? two(esc(mapLabel(map)), `${esc(map)} ${x}, ${y}`) : two('Loja aberta por NPC')}</td><td class="r">${coin ? `${fmt(price)} pontos` : `<span class="ui-zeny">${fmt(price)} z</span>`}</td><td>${atlas(map)}</td></tr>`],
	swap: [[['Como', 'auto'], ['O que pede', '56%']], ([, kind, a, b, need, zeny]) => (kind === 'synth'
		? `<tr data-go="${a}"><td>${itemCell(a)}</td><td>${needs(need)}<span class="sm">${b < need.length ? `quaisquer ${fmt(b)} de ${fmt(need.length)}` : ''}</span></td></tr>`
		: `<tr><td>${two(kind === 'craft' ? `Fabricação: ${esc(a)}` : 'Loja de troca', kind === 'craft' ? '' : esc([b ? mapLabel(b) : a, zeny ? `mais ${fmt(zeny)} z` : ''].filter(Boolean).join(', ')))}</td><td>${needs(need)}</td></tr>`)],
	npc: [[['Quem entrega', '32%'], ['Lugar', 'auto'], ['Pede', '122px'], ['', '74px']], ([, kind, name, map, x, y, file, asks]) => `<tr title="${esc(file)}"><td class="bi-tagline">${two(esc(name || 'NPC'), `<span class="ui-tag ${TAG[kind]?.[0] || ''}">${TAG[kind]?.[1] || esc(kind)}</span>`)}</td><td>${map ? two(esc(mapLabel(map)), `${esc(map)} ${x}, ${y}`) : '<span class="ui-muted">—</span>'}</td><td>${asks.length ? needs(asks.map(i => [i, 1]), 2) : '<span class="ui-muted">—</span>'}</td><td>${atlas(map)}</td></tr>`],
	in: [[['Vem nela', 'auto'], ['Situação', '38%'], ['Ao abrir', '112px', 'r']], ([id, ppm]) => { const s = Banco.state(id); return `<tr data-go="${id}"><td>${itemCell(id)}</td><td><span class="bi-it">${Banco.dot(s)}<span class="ui-dim cut">${STATES[s] || ''}</span></span></td><td class="r">${chance(ppm)}</td></tr>`; }],
};
function drawWays() {
	const waiting = !page, box = $('.bi-pane');
	if (!box) return;
	if (!waiting && (!way || !rowsOf(way).length)) way = pickWay();
	$$('.bi-ways [data-way]').forEach(b => {
		const w = b.dataset.way, n = waiting ? 0 : rowsOf(w).length;
		b.disabled = !n;
		b.classList.toggle('on', w === way);
		set(b.querySelector('.c'), waiting ? '…' : w === 'mer' ? (n ? '●' : '–') : fmt(n));
	});
	if (waiting) { box.innerHTML = Banco.ready() ? '<table class="ui-table"><tbody>' + '<tr><td><span class="ui-sk" style="width:70%"></span></td></tr>'.repeat(5) + '</tbody></table>' : ''; return; }
	if (page.error) { box.innerHTML = `<div class="ui-empty bi-again" style="cursor:pointer">${esc(retry(page.error))}</div>`; return; }
	const all = way ? rowsOf(way) : [];
	if (!all.length) { box.innerHTML = '<div class="ui-empty">Nenhum caminho para mostrar.</div>'; box.scrollTop = 0; return; }
	if (way === 'mer') { box.innerHTML = `<div class="ui-empty">Preço de mercado: <b class="ui-zeny">${fmt(MarketPrices.price(cur))} z</b>Se há alguém vendendo agora aparece no Mercado do item.<button class="ui-btn sm" data-market="${cur}">Abrir o Mercado do item</button></div>`; return; }
	const [cols, row] = VIEW[way];
	if (way === 'box') all.sort((a, b) => Banco.state(a[1]) - Banco.state(b[1]) || b[2] - a[2]);
	else if (way === 'in') all.sort((a, b) => (Banco.state(cur) > 0 ? Banco.state(b[0]) - Banco.state(a[0]) : 0) || b[1] - a[1] || a[0] - b[0]);
	else if (way === 'shop') all.sort((a, b) => a[5] - b[5]);
	box.innerHTML = table(cols, all.slice(0, MAX).map(row).join('')) + (all.length > MAX ? `<div class="ui-empty">e mais ${fmt(all.length - MAX)}</div>` : '');
	box.scrollTop = 0;
	fillSlots(box);
}

// ---------------------------------------------------------------- marcas e incluir no servidor
/** Os selecionados ou, sem seleção, os itens da lista de agora; em Visuais, um por visual (de preferência costume), ou todos os itens deles para marcar. */
const listed = every => (sel.size ? [...new Set(every && visual() ? [...sel].flatMap(id => cat?.get(lookKey(id))?.ids || [id]) : sel)] : !visual() ? [...list] : every ? list.flatMap(l => l.ids) : list.map(doVisual));
const daLoja = () => listed(true).filter(id => (S.from === 'tb' ? Banco.loja(id) === 'tb' : Banco.tirado(id)));
async function mark(ids, v) {
	try { await Banco.setMark(ids, v); } catch (error) { toast(error.message, 'bad'); return; }
	if (ids.length > 1) toast(v ? `${count(ids.length, 'item marcado', 'itens marcados')}: ${MARKS[v].toLowerCase()}.` : `${count(ids.length, 'marca tirada', 'marcas tiradas')}.`);
}
function markMenu(event) {
	const ids = listed(true), go = v => async () => {
		if (ids.length > 50 && !await UiTheme.winConfirm(win, { title: v ? `Marcar ${fmt(ids.length)} itens?` : `Tirar a marca de ${fmt(ids.length)} itens?`, text: v ? `Todos ficam como "${MARKS[v]}". A marca que já existe é trocada.` : 'As marcas de todos eles saem.', ok: v ? 'Marcar' : 'Tirar' })) return;
		mark(ids, v);
	};
	PopupMenu.open(event.clientX, event.clientY, [{ title: sel.size ? count(ids.length, 'item selecionado', 'itens selecionados') : count(ids.length, 'item na lista', 'itens na lista') }, { label: MARKS[1], icon: '★', action: go(1) }, { label: MARKS[2], icon: '–', action: go(2) }, '-', { label: 'Tirar a marca', action: go(0) }]);
}
function copia(text, done) { navigator.clipboard?.writeText(text).then(() => toast(done), () => toast('Não consegui copiar.', 'bad')); }
/** O item não está na loja, mas depende de um que só ela dá: abre esse (#1866). */
async function vaiRaiz(id) {
	try {
		const r = await Banco.raiz(id);
		if (id !== cur) return;
		if (r) { show(r); toast(`${infoOf(id).name} depende de ${infoOf(r).name}, que só a loja dá.`, ''); }
		else if ((page?.shop || []).some(s => s[5])) { way = 'shop'; drawWays(); toast('Um NPC vende este item por pontos de cash.', ''); }
		else toast('Não achei de que item da loja ele depende.', 'warn');
	} catch (error) { toast(error.message, 'bad'); }
}
/** Tira da loja de cash e dos pacotes dela, ou devolve (GM). Um só, direto: dá para desfazer no mesmo botão. */
async function loja(ids, volta) {
	if (ids.length > 1 && !await UiTheme.winConfirm(win, { title: volta ? `Devolver ${fmt(ids.length)} itens à loja?` : `Tirar ${fmt(ids.length)} itens da loja?`, text: volta ? 'Voltam à venda e aos pacotes de onde saíram.' : 'Deixam de ser vendidos e de sair dos pacotes. Dá para devolver depois, pelo filtro Tirados da loja.', ok: volta ? 'Devolver' : 'Tirar' })) return;
	try {
		const r = await CaixasApi.fora(ids, volta);
		toast(r.n ? `${count(r.n, volta ? 'item devolvido à loja' : 'item tirado da loja', volta ? 'itens devolvidos à loja' : 'itens tirados da loja')}.${r.nao.length ? ` Não consegui mudar ${count(r.nao.length, 'pacote', 'pacotes')}: ${r.nao[0][1]}.` : ''}` : r.nao.length ? `Não consegui: ${r.nao[0][1]}.` : 'Nada mudou.', r.n && !r.nao.length ? 'ok' : 'warn');
		if (r.n) ids.forEach(id => sel.delete(id));
		CaixasApi.changed('banco');
		await reload();
	} catch (error) { toast(error.message, 'bad'); }
}

// ---------------------------------------------------------------- carregar
async function reload() {
	failed = '';
	const ok = await loadRetry(async () => { await Banco.load(); return true; }, { alive: () => win.__active, onFail: error => { failed = error.message; if (win.__active) paint(); } });
	if (!ok || !win.__active) return;
	onde.le();
	if (!cat) run();   // os itens já aparecem; caixas e visuais chegam em seguida
	try { await Banco.loadBoxes(); } catch { /* sem as listas de caixa: só não mostra o que elas destravam */ }
	try { if (!Armario.data) await Armario.load(); cat = await Armario.catalog(); } catch { cat ||= new Map(); }
	if (!win.__active) return;
	run(true);
	if (!cur && list.length) show(visual() ? sorted(list[0].ids)[0] : list[0]);
	else if (cur) { curLook = lookKey(cur); fetchPage(false); }
}
function changed() {   // conta, marcas, itens editados ou armário mudaram
	info = new Map();
	if (cat && Armario.visuals) cat = Armario.visuals;
	if (cur) curLook = lookKey(cur);
	if (!win.__active) return;
	onde?.le();
	run(true);
	if (cur) fetchPage(false);
}
function resetFilters(more = {}) {
	Object.assign(S, { q: '', type: '', loc: '', from: '', why: '', mark: '', st: '', made: false, miss: false }, more);
	syncFilters();
}
function syncFilters() {
	const q = $('.bi-q');
	if (fold(q.value.trim()) !== S.q) q.value = S.q;
	$$('[data-f]').forEach(s => { s.value = S[s.dataset.f]; });
	$('.bi-made').checked = S.made;
	$('.bi-miss').checked = S.miss && visual();
	$('.bi-miss').disabled = !visual();
	$$('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === prefs.mode));
	$$('[data-size]').forEach(b => { b.disabled = !visual(); b.classList.toggle('on', b.dataset.size === prefs.card); });
	$$('.bi-loc-item').forEach(o => { o.disabled = visual(); });
}

// ---------------------------------------------------------------- janela
let pending = null;
win.setTransport = Banco.setTransport;
win.open = function () { keepOpen = true; if (!this.__active) this.append(); else this.focus?.(); reload(); };
win.close = function () { keepOpen = false; sel.clear(); ancora = null; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
/** Abre num item (id) ou num visual ({ look: "lugar.view" }): de lá vêm todos os itens com aquele desenho. */
win.openAt = function (target) {
	const id = Number(target?.look ? 0 : target) || 0;
	pending = null;
	this.open();
	if (id) show(id);
	else if (target?.look) {
		const go = () => { const l = cat?.get(target.look); if (l) show(sorted(l.ids)[0]); };
		if (cat && Banco.ready()) go(); else pending = go;
	}
};

/** Troca o tamanho dos cards sem perder o lugar: o primeiro visual à vista continua no alto. */
function setCard(size) {
	const box = $('.bi-list'), per = () => Math.max(1, Math.floor((box.clientWidth - 6) / card().w)), first = Math.floor(box.scrollTop / card().h) * per();
	prefs.card = size;
	save();
	syncFilters();
	$('.bi-pad').style.minHeight = `${Math.ceil(list.length / per()) * card().h + 6}px`;
	box.scrollTop = Math.floor(first / per()) * card().h;
	paint();
}
function onClick(event) {
	const t = s => event.target.closest(s);
	let x;
	if ((x = t('[data-close]')) || event.target.classList.contains('ui-dialog')) { t('.ui-dialog').hidden = true; return; }
	if ((x = t('.bi-row, .bi-tile')) && (event.ctrlKey || event.shiftKey || t('.bi-sel'))) { for (const [i, n] of live) if (n === x) { clicaSel(i, event.shiftKey); break; } return; }
	if (t('.bi-all')) { const on = !(list.length && list.every(marcado)); list.forEach(l => seleciona(l, on)); paint(); drawSel(); }
	else if (t('.bi-clear')) { sel.clear(); ancora = null; paint(); drawSel(); }
	else if ((x = t('[data-mode]'))) { prefs.mode = x.dataset.mode; save(); if (visual() && S.loc && !PLACES.some(p => p.loc === S.loc)) S.loc = ''; syncFilters(); run(); }
	else if ((x = t('[data-size]'))) setCard(x.dataset.size);
	else if ((x = t('[data-st]'))) { S.st = x.dataset.st; run(); }
	else if ((x = t('[data-map]'))) UIManager.getComponent('AtlasWindow')?.showMap?.(x.dataset.map);
	else if ((x = t('[data-cp]'))) copia(x.dataset.cp, `ID ${x.dataset.cp} copiado.`);
	else if ((x = t('[data-put]'))) incluir.abrir([+x.dataset.put]);
	else if ((x = t('[data-fora]'))) loja([+x.dataset.fora], false);
	else if ((x = t('[data-raiz]'))) vaiRaiz(+x.dataset.raiz);
	else if ((x = t('[data-volta]'))) loja([+x.dataset.volta], true);
	else if ((x = t('[data-mark]'))) { const v = +x.dataset.mark; mark([cur], Banco.mark(cur) === v ? 0 : v); }
	else if ((x = t('[data-market]'))) globalThis.__mercadoRapido?.openFor?.(+x.dataset.market);
	else if (t('[data-try]')) globalThis.__armarioWindow?.tryLook?.(curLook, cur);
	else if (t('[data-cash]')) globalThis.__cashShopWindow?.open?.();
	else if ((x = t('[data-hist]'))) { at += +x.dataset.hist; show(hist[at], { push: false }); }
	else if ((x = t('[data-same]'))) show(+x.dataset.same);
	else if ((x = t('[data-go]'))) show(+x.dataset.go);
	else if ((x = t('[data-way]'))) { way = x.dataset.way; drawWays(); }
	else if ((x = t('[data-id]'))) show(+x.dataset.id);
	else if ((x = t('[data-look]')) && x.classList.contains('bi-tile')) show(sorted(cat.get(x.dataset.look).ids)[0]);
	else if (t('.bi-retry')) { failed = ''; paint(); reload(); }
	else if (t('.bi-again')) fetchPage(true);
	else if (t('.bi-markall')) markMenu(event);
	else if (t('.bi-copyall')) { const l = listed(true); copia(l.join(','), `${count(l.length, 'ID copiado', 'IDs copiados')}.`); }
	else if (t('.bi-putall')) { if (S.from === 'tb' || S.from === 'fora') loja(daLoja(), S.from === 'fora'); else incluir.abrir(listed(false), { umPorVisual: visual() }); }
	else if (t('.bi-help')) $('.bi-helpbox').hidden = false;
	else if (t('.bi-close')) win.close();
}
/** Clique direito na linha, no desenho, na ficha e nas tabelas: o mesmo menu do ícone do item (que o ItemSlot já abre). Num dos selecionados, com dois ou mais, vale para todos. */
let noBanco = false;   // o menu que está sendo montado nasceu aqui: aviso e pergunta saem nesta janela
function rowMenu(event) {
	noBanco = true;
	setTimeout(() => { noBanco = false; });
	const t = s => event.target.closest(s);
	if (t('.ui-dialog')) return;
	const x = t('.bi-row, .bi-tile, [data-go]'), look = x?.classList.contains('bi-tile') && cat?.get(x.dataset.look);
	const id = look ? doVisual(look) : Number(x?.dataset.id || x?.dataset.go) || (t('.bi-head, .bi-best') ? cur : 0);
	if (!id) return;
	if (sel.size > 1 && t('.bi-list') && (look ? marcado(look) : sel.has(id)) && ItemMenu.openMany(event, { items: [...sel].map(ITID => ({ ITID })), host: win }, 'banco')) return;
	if (t('[data-slot]')) return;   // o ícone tem o dele
	event.preventDefault();
	event.stopImmediatePropagation();
	if (event.shiftKey) { ItemSlot.showInfo(id); return; }
	const item = { ITID: id };
	PopupMenu.open(event.clientX, event.clientY, [{ title: infoOf(id).name }, { label: 'Ver detalhe', icon: '🔍', action: () => ItemSlot.showInfo(id) }, ...ItemMenu.extras(item, 'slot', 'meio'), ...ItemMenu.extras(item, 'slot', 'fim')]);
}
/** "Origem do item ▸" em todo menu de item do jogo (GM, #1865). Fora do Banco, o aviso sai na janela da seleção ou na coluna de avisos, e a pergunta por cima do jogo. */
const foraDaqui = host => (noBanco ? undefined : {
	toast: (text, kind = 'ok', acao = null) => (host ? UiTheme.winToast(host, text, kind, 0, acao)
		: NotifyCenter.aviso({ icon: kind === 'bad' || kind === 'warn' ? '⚠' : '📍', title: 'Origem do item', text, ...(acao ? { button: acao.label, action: acao.run } : {}) })),
	pergunta: o => UiTheme.gameConfirm(o),
});
ItemMenu.registrar(item => {
	const id = Number(item?.ITID ?? item) || 0;
	return id && onde && ItemEditLive.isGM() ? onde.menu([id], foraDaqui()) : [];
}, { lugar: 'fim', ordem: 85, varios: q => (onde && ItemEditLive.isGM() ? onde.menu(q.ids, foraDaqui(q.host)) : []) });
function onListKey(event) {
	if (event.key === ' ' && !visual() && list.includes(cur)) { event.preventDefault(); event.stopPropagation(); clicaSel(list.indexOf(cur), event.shiftKey); return; }
	const d = { ArrowDown: 1, ArrowUp: -1 }[event.key];
	if (!d || visual() || !list.length) return;
	event.preventDefault();
	event.stopPropagation();
	const i = Math.max(0, Math.min(list.length - 1, list.indexOf(cur) + d)), box = $('.bi-list');
	if (i * ROW < box.scrollTop) box.scrollTop = i * ROW;
	else if ((i + 1) * ROW > box.scrollTop + box.clientHeight) box.scrollTop = (i + 1) * ROW - box.clientHeight;
	show(list[i]);
}
win.init = function () {
	const r = this.getRoot(), opt = (v, t, cls = '') => `<option value="${v}" class="${cls}">${t}</option>`;
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.bi-title');
	const f = k => r.querySelector(`[data-f="${k}"]`), why = c => opt(c, WHY[c][0]);
	const tipo = (v, t) => `<option value="${v}" data-t="${t}">${t}</option>`;
	f('type').innerHTML = `${tipo('', 'Todo tipo')}<optgroup label="Grupos">${tipo('eq', 'Equipamentos')}${tipo('cos', 'Visuais')}${tipo('box', 'Caixas')}</optgroup><optgroup label="Um tipo">${['Costume', ...new Set(Object.values(TYPE))].map(t => tipo(t, t)).join('')}</optgroup>`;
	f('loc').innerHTML = opt('', 'Todo lugar') + LOCS.map(([k, t]) => opt(k, t, PLACES.some(p => p.loc === k) ? '' : 'bi-loc-item')).join('');
	f('from').innerHTML = `${opt('', 'Toda origem')}<optgroup label="Loja de cash">${opt('so', 'Só na loja de cash')}${opt('dep', 'Depende de algo da loja')}${opt('tb', 'Na loja e em outro lugar')}${opt('fora', 'Tirados da loja')}</optgroup><optgroup label="De onde vem">${opt('only', 'Só por caixa')}${WAYS.slice(0, 7).filter(w => w[0] !== 'cash').map(([k, t]) => opt(k, t)).join('')}${opt('cash', 'Vendido na loja de cash')}</optgroup>`;
	f('why').innerHTML = `${opt('', 'Todo motivo')}<optgroup label="Depende de">${['npc', 'quest', 'event', 'inst'].map(why).join('')}</optgroup><optgroup label="Sem caminho">${['none', 'evoff', 'nomob', 'swap', 'closed', 'deact'].map(why).join('')}</optgroup>`;
	f('mark').innerHTML = opt('', 'Toda marca') + opt('1', MARKS[1]) + opt('2', MARKS[2]) + opt('none', 'Sem marca');
	r.querySelector('.bi-chips').innerHTML = [['', 'Tudo'], ...STATES.map((t, i) => [String(i), t])].map(([s, t]) => `<button class="ui-chip" data-st="${s}">${s === '' ? '' : Banco.dot(+s)}${t}<span class="n">0</span></button>`).join('')
		+ '<span class="grow"></span><label class="ui-check" title="Só os itens criados no Editor de itens"><input type="checkbox" class="bi-made"><i></i>Criados por mim</label><label class="ui-check" style="margin-left:8px" title="Vale na lista de Visuais"><input type="checkbox" class="bi-miss"><i></i>Só o que falta no Armário</label>';
	[`${Banco.dot(0)}<b>Dá para conseguir:</b> monstro que nasce em mapa, loja, loja de cash, caixa nossa, Caçadas, NPC que só pede itens, ou caixa e troca que dependem só disso.`,
		`${Banco.dot(1)}<b>Depende de quest ou evento:</b> só uma quest, um evento ou uma instância entrega.`,
		`${Banco.dot(2)}<b>Sem caminho hoje:</b> nada que funcione no servidor entrega o item.`].forEach((t, i) => { r.querySelector(`.bi-h${i}`).innerHTML = t; });
	r.addEventListener('click', onClick);
	r.addEventListener('change', event => {
		const n = event.target;
		if (n.dataset.f) { S[n.dataset.f] = n.value; run(); }
		else if (n.classList.contains('bi-made')) { S.made = n.checked; run(); }
		else if (n.classList.contains('bi-miss')) { S.miss = n.checked; run(); }
	});
	r.addEventListener('keydown', event => { if (event.target.matches('input, select') && event.key !== 'Escape') event.stopPropagation(); });
	let typing = null;
	const q = r.querySelector('.bi-q');
	q.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { if (!win.__active) return; S.q = fold(q.value.trim()); run(); }, 160); });
	const comum = { info: infoOf, nome: id => infoOf(id).name, toast, pergunta: o => UiTheme.winConfirm(this, o), mem: (prefs.inc ||= {}), grava: save };
	onde = montarOnde({ ...comum,
		abrir: (ids, destino) => { if (!this.__active) { this.open(); show(ids[0]); } else this.focus?.(); incluir.abrir(ids, { destino }); },
		feito: ids => { ids.forEach(id => sel.delete(id)); return this.__active ? reload() : Banco.load().catch(() => {}); } });
	incluir = montarIncluir(this, { ...comum, fill: fillSlots, onde });
	r.addEventListener('contextmenu', rowMenu, true);
	const box = r.querySelector('.bi-list');
	let raf = 0;
	box.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (win.__active) paint(); }); });
	box.addEventListener('keydown', onListKey);
	MobTooltip.delegate(r, 'tr[data-mob]', el => +el.dataset.mob);
	const frame = () => r.querySelector('#BancoWindow');
	resizer = WinResize.attach(this, { box: frame, prefs, min: { w: 1180, h: 600 }, onResize: () => { if (win.__active) paint(); } });
	maxer = WinMax.attach(this, { box: frame, prefs, restore: () => resizer.apply(), onChange: () => { if (win.__active) paint(); } });
	keyControl = mountHotkeyControl({ root: r, record: r.querySelector('.bi-key'), clear: r.querySelector('.bi-key-clear'), theme: 'dark', get: hotkey.key, set: hotkey.set });
	syncFilters();
};
win.onAppend = function () { resizer?.apply(); maxer?.apply(); syncFilters(); drawCard(); run(true); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const open = $$('.ui-dialog').find(d => !d.hidden);
	if (open) open.hidden = true; else this.close();
	return false;
};
win.onRemove = function () {
	clearTimeout(drawing);
	keyControl?.cancel?.();
	$$('.ui-dialog').forEach(d => { d.hidden = true; });
	live.forEach(x => x.remove()); live.clear();
	if (!maxer?.on()) { prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; }
	save();
};

Banco.onChange(() => { changed(); if (pending && cat) { const go = pending; pending = null; go(); } });
Armario.onChange(changed);   // visual registrado, ou item que mudou de lugar
window.addEventListener('ro-itemedit', changed);   // nome, tipo e lugar valem na hora, mesmo que a conta do servidor não mude
MarketPrices.onChange(() => { if (win.__active && page) drawWays(); });
icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
icon.onAppend = function () { if (keepOpen && !win.__active) win.open(); };
globalThis.__bancoWindow = win;
export const bancoIcon = UIManager.addComponent(icon);
const hotkey = Hotkeys.register({
	id: 'banco.open', label: 'Abrir o Banco de itens', module: 'Banco de itens', group: 'midgard', icon: bancoIcon,
	legacy: { prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});

export default UIManager.addComponent(win);
