/**
 * Janela Tudo que eu tenho (épico 97, #1615 a #1618). Prévia aprovada: ro-source/docs/itens-por-uso/preview.html; plano e regras: PLANO.md na mesma pasta.
 * Dados e movimento: Tudo.js; uso de cada item: TudoUso.js; servidor: midgard/tudo.hpp. Aqui só a tela.
 *
 * - Lugares à esquerda (os depósitos com o nome, o ícone, a cor e a ordem da Kafra), itens no meio, a mochila do personagem atual à direita.
 * - Nenhum item sai duas vezes na mesma tela: abas e seções são filtros, e o item mora no uso principal.
 * - Só o que está à vista existe na página (VirtualList), e a célula pronta é guardada por item: trocar de aba não remonta nada.
 * - Mover: menu, duplo clique, Ctrl+clique, arrastar ou a barra dos marcados. Item com outro personagem é só consulta.
 * - Juntar cópias (#1631): o mesmo equipamento num quadrinho só, sem olhar os afixos (`family`); ao mover, a janelinha pergunta qual (`openPick`).
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemTile from 'UI/Components/ItemTile/ItemTile.js';
import ItemGrid from 'UI/Components/ItemGrid/ItemGrid.js';
import ItemMenu from 'UI/Components/ItemMenu/ItemMenu.js';
import ItemMarks from 'UI/Components/ItemMarks/ItemMarks.js';
import ItemTooltip, { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import KafraLote from 'UI/Components/KafraLote/KafraLote.js';
import { CATEGORIES, categoryOf } from 'UI/Components/ItemCategory/ItemCategory.js';
import { Paginas } from 'UI/Components/Storage/StoragePages.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import WinMax from 'UI/Components/UiTheme/WinMax.js';
import VirtualList from 'UI/Components/UiTheme/VirtualList.js';
import DragLote from 'UI/Components/UiTheme/DragLote.js';
import AreaSelect from 'UI/Components/UiTheme/AreaSelect.js';
import loadRetry, { RETRY_TEXT } from 'UI/Components/UiTheme/LoadRetry.js';
import Tudo, { VESTIDO, FAVORITO } from './Tudo.js';
import Uso, { TABS, SECAO, OFICIOS, MANY } from './TudoUso.js';
import html from './TudoWindow.html?raw';
import css from './TudoWindow.css?raw';

const win = new GUIComponent('TudoWindow', css);
win.render = () => html;

const icon = new GUIComponent('TudoIcon', ':host{--ui-mod:#6f8fd0;right:3px;top:221px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px}');
icon.render = () => '<button class="ui-hudbtn" title="Tudo que eu tenho"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M3 9.5 12 5l9 4.5V20H3z"/><path d="M7 20v-7h10v7"/><path d="M7 16.5h10"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('TudoWindow', { x: 160, y: 60, w: 0, h: 0, max: false, hotkey: null, mode: 'uso', group: 'sec', order: 'id', dep: false, bag: true, bagW: 300, bagCat: '', open: false, src: '*', tab: 'of', char: 0, when: '', lo: 0, hi: 0, join: false }, 1.0);
const save = () => prefs.save?.();

const STEP = ItemTile.STEP, BAG_MIN = 210, GAP = [10, 6];
const CRAFT_COLOR = { 2: '#b4540a', 3: '#23854a', 4: '#a03434', 5: '#6a4fc9' };   // tema: dado, a cor de cada ofício é igual nos dois temas (.k2 a .k5 no CSS)
const BANDS = [[1, 30], [31, 60], [61, 99], [100, 150], [151, 199], [200, 275]];
const GEAR_PAGE = /^(T\d+\b|Lava\b)/i;   // depósitos de equipamento por nível: uma linha só, que abre
const ALL_AT = { '*': 'Kafra e mochilas', 'k:*': 'Só a Kafra', 'm:*': 'Só mochilas' };
const USED = { c: 'Cozinha', a: 'Alquimia', f: 'Ferreiro', t: 'Tecelão', s: 'Habilidade', b: 'Pet', p: 'Produção', g: 'Change M.' };
const COSTUME = 59, SHADOW = 58;
const TIPO = CATEGORIES.map(c => [c.id, c.label]);

let keepOpen = false, resizer = null, maxer = null, keyControl = null, grid = null, bag = null, failed = '', busy = false;
const S = { sec: '', q: '' }, lastTab = {};   // lastTab: a aba em que cada visão (Tipo, Uso) estava
let autoTab = false;              // a aba Todos de agora veio da troca de visão, não de um clique
const marks = new Set();          // chaves das entradas marcadas
let lastMark = null, shown = [], bagShown = [], drag = null, asking = null, usingItem = null;
const cells = new Map(), bagCells = new Map();   // célula pronta por item
let picker = null, choice = null, later = false;
let kids = [];                    // depósitos da linha "T1 a T6 e Lava"

const root = () => win.getRoot();
const $ = s => root().querySelector(s);
const $$ = s => [...root().querySelectorAll(s)];
const fmt = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const count = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many}`;
const set = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };
const toast = (text, kind = 'ok', act = null) => UiTheme.winToast(win, text, kind, 0, act);
const uso = () => prefs.mode === 'uso';
const collator = new Intl.Collator('pt-BR', { numeric: true });

// ---------------------------------------------------------------- lugares
const place = k => Tudo.places.get(k);
const placeName = k => {
	if (ALL_AT[k]) return ALL_AT[k];
	if (k === 'g:*') return kidsName();
	const p = place(k);
	if (!p) return '';
	return p.kind === 'k' ? Paginas.name(p.id, p.server) : p.kind === 'c' ? `${p.name} (carrinho)` : p.name;
};
function kidsName() {
	const names = kids.map(placeName), t = names.map(n => /^T(\d+)/i.exec(n)?.[1]).filter(Boolean).map(Number), rest = names.filter(n => !/^T\d/i.test(n));
	return [t.length > 1 ? `T${Math.min(...t)} a T${Math.max(...t)}` : t.length ? `T${t[0]}` : '', ...rest].filter(Boolean).join(' e ');
}
const inPlace = (k, src) => src === '*' || (src === 'k:*' ? k[0] === 'k' : src === 'm:*' ? k[0] !== 'k' : src === 'g:*' ? kids.includes(k) : k === src || (src[0] === 'm' && k === `c${src.slice(1)}`));
const qty = (e, src) => { let n = 0; for (const [k, v] of e.at) if (inPlace(k, src)) n += v.n; return n; };
const inSrc = (e, src) => { if (src === '*') return true; for (const k of e.at.keys()) if (inPlace(k, src)) return true; return false; };
const spots = (e, src = '*') => [...e.at].filter(([k]) => inPlace(k, src)).sort((a, b) => b[1].n - a[1].n);
function placeIcon(k, tip = false) {
	const box = document.createElement('span'), p = place(k);
	const color = p?.kind === 'k' ? Paginas.color(p.id) : 'var(--ui-tx-3)', pic = p?.kind === 'k' ? Paginas.icon(p.id) : 0;
	box.className = `td-ic${pic ? ' pic' : ''}`;
	box.style.setProperty('--pc', color);
	if (tip) box.style.cssText += `;flex:none;width:22px;height:22px;display:grid;place-items:center;border-radius:min(4px, var(--ui-r-max, 99px));border:1px solid ${pic ? color : 'transparent'}`;
	if (pic) box.append(ItemSlot.img(pic));
	else {
		const b = document.createElement('b');
		b.textContent = p?.kind === 'k' ? p.id : p ? p.name[0] : k === 'g:*' ? 'T' : '∑';
		if (tip) b.style.cssText = `width:18px;height:18px;border-radius:min(4px, var(--ui-r-max, 99px));font:700 11px/18px var(--ui-font);text-align:center;color:#fff;background:${color}`;   // tema: dado, a cor escolhida pelo jogador
		box.append(b);
	}
	return box;
}

// ---------------------------------------------------------------- filtros
/** Abas em que "Para" e o nível valem: em Tipo, a Equipamentos do Uso vira estas três (#1747). */
const GEAR_TABS = new Set(['armor', 'weapon', 'costume']);
const gearOn = () => (uso() ? prefs.tab === 'eq' : GEAR_TABS.has(prefs.tab));
const chars = () => [...Tudo.places.values()].filter(p => p.kind === 'm');
const who = () => chars().find(p => p.id === prefs.char) || null;
function range() {
	const lv = who()?.lv || 0, w = prefs.when;
	if (w === 'now') return [0, lv];
	if (w === 'faixa') return [prefs.lo, prefs.hi || 999];
	if (/^t\d/.test(w)) return BANDS[w[1] - 1];
	return w ? [lv + 1, Math.max(lv + 1, Math.min(275, lv + Number(w)))] : [0, 999];
}
/** 1 = a classe dele usa; 2 = usa essa ou uma que ele ainda pode virar. O nível fica de fora. */
function fitOf(e, p) {
	const k = `${p.id}.${p.cls}`;
	let v = e.fit.get(k);
	if (v === undefined) {
		const w = ItemMeta.playerOf(p.cls, p.lv, p.sex === 'M');
		v = (ItemMeta.classFits(e.item, w) ? 1 : 0) | (ItemMeta.classFits(e.item, w, true) ? 2 : 0);
		e.fit.set(k, v);
	}
	return v;
}
const maxLv = e => ItemMeta.get(e.item)?.elvMax || 0;
function fits(e, p, lim) {
	if (!p && !prefs.when) return true;
	if (!e.gear || e.auto[0] === 60) return false;
	const lv = Math.max(1, e.lv);   // sem nível mínimo = nível 1
	if (lv < lim[0] || lv > lim[1]) return false;
	if (!p) return true;
	const max = maxLv(e);
	if (max && p.lv > max) return false;
	return !!(fitOf(e, p) & (prefs.when === 'now' ? 1 : 3));
}
const tipoOf = e => (e.tipo ||= { tab: categoryOf(e.item), sec: ItemGrid.groupOf(e.item, 'type').label });
const inTab = (e, tab) => tab === '*' || (uso() ? Uso.inTab(e.id, e.auto, tab) : tipoOf(e).tab === tab);
const serves = (e, sec) => (uso() ? Uso.serves(e.id, e.auto, Number(sec)) : tipoOf(e).sec === sec);
const strip = () => (uso() ? TABS.map(([k, l]) => [k, l]) : TIPO);
const secName = s => (uso() ? SECAO[s] : s);
const SORT = {
	id: (a, b) => (a.gear && b.gear ? (gearOn() && prefs.when === 'now' ? b.lv - a.lv : a.lv - b.lv) : 0) || a.id - b.id,
	name: (a, b) => collator.compare(a.name, b.name),
	qty: (a, b) => qty(b, prefs.src) - qty(a, prefs.src),
};
/** Costumes e Shadow gear são um filtro só, mas a grade os divide pelo lugar, como o Agrupar: slot da Kafra. */
function split(list, code) {
	const by = new Map();
	for (const e of list) {
		const g = e.slotGroup ||= ItemGrid.groupOf(e.item, 'slot'), label = g.label.replace(/^(Visual|Sombra) · /, '');
		if (!by.has(label)) by.set(label, { key: `${code}:${label}`, name: `${SECAO[code]} · ${label}`, order: g.order + (label.includes(' + ') ? 10 : 0), items: [] });
		by.get(label).items.push(e);
	}
	return [...by.values()].sort((a, b) => a.order - b.order || collator.compare(a.name, b.name));
}

// ---------------------------------------------------------------- juntar cópias
const pools = [new Map(), new Map(), new Map()];   // uma por uso no draw: o que está aqui, o que passa no filtro e a lista de lugares
/** Uma entrada que vale por várias cópias: soma os lugares delas e mostra a peça sem os afixos. */
function family(fam, copies, pool) {
	let f = pool.get(fam);
	if (!f) {
		const e = copies[0], item = { ...e.item, Options: [] };
		pool.set(fam, f = { key: `F:${fam}`, id: e.id, fam, item, name: itemName(item) || e.name, gear: true, fit: new Map() });
	}
	const low = copies.reduce((a, b) => (b.lv < a.lv ? b : a));
	Object.assign(f, { copies, at: new Map(), lv: low.lv, less: low.less, auto: copies[0].auto });
	for (const e of copies) for (const [k, v] of e.at) {
		const at = f.at.get(k);
		if (at) { at.n += v.n; at.rows.push(...v.rows); } else f.at.set(k, { n: v.n, rows: [...v.rows] });
	}
	return f;
}
function join(list, pool) {
	if (!prefs.join) return list;
	const by = new Map(), out = [];
	for (const e of list) {
		if (!e.fam) out.push(e);
		else if (by.has(e.fam)) by.get(e.fam).push(e);
		else { by.set(e.fam, [e]); out.push(e.fam); }
	}
	return out.map(x => (typeof x !== 'string' ? x : by.get(x).length === 1 ? by.get(x)[0] : family(x, by.get(x), pool)));
}

// ---------------------------------------------------------------- desenho
function draw(keep = true) {
	if (!win.__active || !grid) return;
	if (prefs.src !== 'g:*' && !ALL_AT[prefs.src] && !place(prefs.src) && Tudo.ready) prefs.src = '*';
	const pages = [...Paginas.order().map(n => `k${n}`), ...[...Tudo.places.values()].filter(p => p.kind === 'k' && !Paginas.order().includes(p.id) && p.used).map(p => p.key)].filter(k => place(k));
	kids = pages.filter(k => GEAR_PAGE.test(placeName(k)));
	if (kids.length < 2) kids = [];
	if (prefs.src === 'g:*' && !kids.length) prefs.src = '*';
	const src = prefs.src, tab = prefs.tab, p = who(), lim = range(), filter = gearOn();
	const hit = Tudo.entries.filter(e => (!S.q || e.text.includes(S.q)));
	const pass = filter ? hit.filter(e => fits(e, p, lim)) : hit;
	const here = join(hit.filter(e => inSrc(e, src)), pools[0]);
	const ok = filter ? join(pass.filter(e => inSrc(e, src)), pools[1]) : here;
	const tabbed = ok.filter(e => inTab(e, tab));
	// abas
	const names = [['*', 'Todos'], ...strip()], tabs = $('.td-tabs');
	if (tabs.dataset.of !== prefs.mode) { tabs.dataset.of = prefs.mode; tabs.innerHTML = names.map(([k, l]) => `<button data-tab="${k}">${esc(l)} <span class="c"></span></button>`).join(''); }
	const inTabs = Object.fromEntries(names.map(([k]) => [k, 0]));
	for (const e of here) { inTabs['*']++; if (uso()) new Set(Uso.of(e.id, e.auto).sec.map(Uso.tabOf)).forEach(t => { inTabs[t]++; }); else inTabs[tipoOf(e).tab]++; }
	for (const b of tabs.children) { const n = inTabs[b.dataset.tab] || 0; b.classList.toggle('on', b.dataset.tab === tab); b.classList.toggle('zero', !n); set(b.querySelector('.c'), fmt(n)); }
	// seções da aba
	const secs = tab === '*' ? [] : uso() ? TABS.find(t => t[0] === tab)[2] : [...new Set(here.filter(e => inTab(e, tab)).map(e => tipoOf(e).sec))].sort(collator.compare);
	const per = new Map(secs.map(s => [s, tabbed.reduce((n, e) => n + (serves(e, s) ? 1 : 0), 0)]));
	$('.td-secs').innerHTML = secs.length ? `<button class="ui-chip${S.sec === '' ? ' on' : ''}" data-sec="">Tudo da aba</button>` + secs.map(s => `<button class="ui-chip${String(s) === S.sec ? ' on' : ''}" data-sec="${esc(s)}" ${per.get(s) || String(s) === S.sec ? '' : 'disabled'}>${esc(secName(s))}<span class="n">${fmt(per.get(s))}</span></button>`).join('') : '';
	// grade
	const list = (S.sec ? tabbed.filter(e => serves(e, S.sec)) : tabbed).sort(SORT[prefs.order] || SORT.id);
	const groups = [];
	const go = (n, all, key) => (all > n ? `<button class="td-go" data-go="${esc(key)}" title="${all - n === 1 ? 'O outro está em outro grupo' : `Os outros ${fmt(all - n)} estão em outro grupo`}">ver todos os ${fmt(all)}</button>` : '');
	const push = (key, name, items, all = items.length, goTo = '') => { if (items.length) groups.push({ key, title: `${esc(name)}${go(items.length, all, goTo)}`, items }); };
	if (prefs.group === 'lugar') {   // cada item sai uma vez, no lugar que tem mais
		const by = new Map();
		for (const e of list) { const k = spots(e, src)[0]?.[0]; if (k) (by.get(k) || by.set(k, []).get(k)).push(e); }
		for (const k of [...pages, ...[...Tudo.places.keys()].filter(x => x[0] !== 'k')]) if (by.has(k)) push(`l:${k}`, placeName(k), by.get(k), list.filter(e => e.at.has(k)).length, `src|${k}`);
	} else {
		const by = new Map();
		for (const e of list) { const s = S.sec ? (uso() ? Number(S.sec) : S.sec) : uso() ? Uso.home(e.id, e.auto, tab) : tipoOf(e).sec; (by.get(s) || by.set(s, []).get(s)).push(e); }
		const order = uso() ? TABS.flatMap(t => t[2]) : [...by.keys()].sort((a, b) => TIPO.findIndex(t => t[0] === tipoOf(by.get(a)[0]).tab) - TIPO.findIndex(t => t[0] === tipoOf(by.get(b)[0]).tab) || collator.compare(a, b));
		for (const s of order) {
			const items = by.get(s);
			if (!items) continue;
			if (uso() && (s === COSTUME || s === SHADOW)) for (const g of split(items, s)) push(g.key, g.name, g.items);
			else push(`s:${s}`, secName(s), items, S.sec || !uso() ? items.length : tabbed.reduce((n, e) => n + (serves(e, s) ? 1 : 0), 0), `sec|${s}`);
		}
	}
	shown = groups.flatMap(g => g.items);
	grid.set(shown, keep, groups);
	$('.td-grid > .ui-empty')?.classList.toggle('td-fail', !!failed);
	set($('.td-count'), Tudo.ready ? `${fmt(shown.length)} de ${count(new Set(Tudo.entries.filter(e => inSrc(e, src)).map(e => (prefs.join && e.fam) || e.key)).size, 'item diferente', 'itens diferentes')}` : 'Lendo…');
	drawRail(pages, join(pass, pools[2]));
	set($('.ui-title-text'), src === '*' ? 'Tudo que eu tenho' : `Tudo que eu tenho: ${placeName(src)}`);
	syncWho();
	syncMarks();
}
function emptyText() {
	if (failed) return failed;
	if (!Tudo.ready) return 'Lendo a Kafra e as mochilas…';
	const p = who(), [lo, hi] = range();
	return `${gearOn() && prefs.when && p ? `Nenhum equipamento para ${p.name}, do nível ${lo} ao ${hi},` : 'Nada'} aqui${S.q ? ' com essa busca' : ''}.`;
}
/** Quantos itens da aba e da seção abertas cada lugar tem. */
function drawRail(pages, list) {
	const n = new Map(), add = k => n.set(k, (n.get(k) || 0) + 1);
	for (const e of list) {
		if (!inTab(e, prefs.tab) || (S.sec && !serves(e, S.sec))) continue;
		const seen = new Set(['*']);
		for (const k of e.at.keys()) {
			if (k[0] === 'k') { seen.add(k); seen.add('k:*'); if (kids.includes(k)) seen.add('g:*'); } else { seen.add(`m${k.slice(1)}`); seen.add('m:*'); }
		}
		seen.forEach(add);
	}
	const row = (k, kid = false) => {
		const c = n.get(k) || 0, pl = place(k), full = pl?.kind === 'k' ? `, ${fmt(pl.used)} de ${fmt(pl.max)} vagas` : '';
		const b = document.createElement('div');
		b.className = `td-pl${kid ? ' kid' : ''}${k === prefs.src ? ' on' : ''}${c ? '' : ' zero'}`;
		b.dataset.src = k;
		b.title = `${placeName(k)}: ${count(c, 'item', 'itens')} da aba aberta${full}`;
		const name = document.createElement('span'), num = document.createElement('span');
		name.className = 'nm'; name.textContent = placeName(k);
		num.className = 'n'; num.textContent = fmt(c);
		b.append(placeIcon(k), name);
		if (k === 'g:*') { const t = document.createElement('span'); t.className = 'tg'; t.dataset.open = '1'; t.title = prefs.open ? 'Fechar' : 'Ver cada depósito'; t.textContent = prefs.open ? '▾' : '▸'; b.append(t); }
		b.append(num);
		return b;
	};
	const head = t => { const h = document.createElement('h4'); h.textContent = t; return h; };
	const rail = $('.td-rail'), top = rail.scrollTop, out = [head('Todos'), row('*'), row('k:*'), row('m:*'), head('Depósitos da Kafra')];
	let grouped = false;
	for (const k of pages) {
		if (!kids.includes(k)) out.push(row(k));
		else if (!grouped) { grouped = true; out.push(row('g:*')); if (prefs.open) out.push(...kids.map(x => row(x, true))); }
	}
	out.push(head('Mochilas'), ...chars().map(c => row(c.key)));
	rail.replaceChildren(...out);
	rail.scrollTop = top;
}
/** Campos sempre no lugar: só mudam o valor e o disabled. "Agora" e "Próximos" precisam de um personagem. */
function syncWho() {
	const on = gearOn(), [lo, hi] = range(), any = !prefs.when, sel = $('.td-char'), list = chars();
	const key = list.map(c => `${c.id}:${c.name}:${c.lv}`).join('|');
	if (sel.dataset.key !== key) { sel.dataset.key = key; sel.innerHTML = '<option value="0">Todos os personagens</option>' + list.map(c => `<option value="${c.id}">${esc(c.name)} (${c.lv})</option>`).join(''); }
	$('.td-who').classList.toggle('off', !on);
	$('.td-who').title = on ? '' : `Vale ${uso() ? 'na aba Equipamentos' : 'nas abas Armaduras, Armas e Costume'}`;
	$$('.td-who select, .td-who input').forEach(e => { e.disabled = !on; });
	sel.value = String(who()?.id || 0);
	$('.td-when').value = prefs.when;
	for (const o of $('.td-when').options) o.disabled = !who() && /^(now|\d+)$/.test(o.value);
	for (const [e, v] of [[$('.td-lo'), any ? '' : lo || 1], [$('.td-hi'), any || hi === 999 ? '' : hi]]) if (root().activeElement !== e) e.value = v;
}
function syncTools() {
	$$('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === prefs.mode));
	$('.td-group').value = prefs.group;
	$('.td-order').value = prefs.order;
	$('.td-dep').classList.toggle('on', !!prefs.dep);
	$('.td-join').classList.toggle('on', !!prefs.join);
	$('.td-bag-toggle').classList.toggle('on', !!prefs.bag);
	$('#TudoWindow').classList.toggle('td-nobag', !prefs.bag);
	bagWidth();
}
function bagWidth() { $('.td-bag').style.setProperty('--bag', `${Math.max(BAG_MIN, prefs.bagW)}px`); }   // o teto, pelo tamanho da janela, está no CSS

// ---------------------------------------------------------------- célula
const PLAIN = { tooltip: false, info: false };
function makeCell(e) {
	let box = cells.get(e.key);
	if (box?.__e === e) return box;
	box = ItemTile.create(e.item, { count: 0, level: 0 }, PLAIN);
	box.classList.add('td-it');
	box.draggable = true;
	box.dataset.key = e.key;
	box.__e = e;
	cells.set(e.key, box);
	return box;
}
function syncCell(box, e) {
	const n = qty(e, prefs.src), where = prefs.dep ? spots(e, prefs.src)[0]?.[0] : '', u = Uso.of(e.id, e.auto);
	const home = S.sec ? Number(S.sec) : Uso.home(e.id, e.auto, prefs.tab);
	const also = uso() ? OFICIOS.filter(([c]) => c !== home && u.sec.includes(c)).map(o => o[0]).join() : '';
	const far = !mine(e, prefs.src).length;
	const worn = [...e.at].some(([k, v]) => inPlace(k, prefs.src) && v.rows.some(r => r.marks & VESTIDO));
	const gear = e.gear && e.item.type !== 10, icon = where ? placeIcon(where) : null;
	if (icon) icon.dataset.k = `${where}.${Paginas.icon(+where.slice(1))}.${Paginas.color(+where.slice(1))}`;
	ItemTile.dress(box, e.item, { count: gear ? 0 : n, copies: gear ? n : 0, level: gear ? e.lv : 0, less: e.less, worn, where: icon, far, on: marks.has(e.key), dot: uso() && u.mine,
		crafts: also ? OFICIOS.filter(([c]) => also.split(',').includes(String(c))).map(([c, l]) => [l, CRAFT_COLOR[c]]) : null });
}
/** Linhas da entrada que podem sair: depósitos, a minha mochila (menos vestido, favorito e travado) e o meu carrinho. */
function mine(e, src = '*') {
	const me = Tudo.me, out = [];
	for (const [k, at] of spots(e, src)) {
		if (k[0] !== 'k' && Number(k.slice(1)) !== me) continue;
		for (const r of at.rows) if (k[0] !== 'm' || (!(r.marks & (VESTIDO | FAVORITO)) && !(r.real && ItemMarks.isLocked(r.real)))) out.push({ place: k, key: r.key, id: r.id, n: r.n });
	}
	return out;
}
function why(e) {
	if (![...e.at.keys()].some(k => k[0] === 'k' || Number(k.slice(1)) === Tudo.me)) return `Está com ${spots(e).map(([k]) => placeName(k)).join(', ')}: por aqui, é só consulta`;
	return 'Vestido, favorito ou travado: não sai da mochila';
}

// ---------------------------------------------------------------- tooltip
function tipRows(e) {
	const out = [], by = Tudo.usesOf(e.id)?.by || {}, home = Uso.home(e.id, e.auto), u = Uso.of(e.id, e.auto);
	const wide = (label, value) => ({ wide: true, label, value });
	const also = u.sec.filter(s => s !== home).map(s => SECAO[s]).join(', ');
	out.push({ title: u.mine ? 'Uso (mudado por você)' : 'Uso', rows: [wide('Fica em', SECAO[home]), also && wide('Também', also)].filter(Boolean) });
	const used = Object.keys(USED).filter(k => by[k]).map(k => {
		const [total, l] = by[k], few = l.slice(0, 4);
		const text = few.map(([x, q]) => (typeof x === 'number' ? Tudo.nameOf(x) : x) + (q > 1 ? ` (${fmt(q)})` : q < 0 ? ` (${fmt(-q)})` : '')).join(', ');
		const left = total - few.reduce((n, [, q]) => n + (q < 0 ? -q : 1), 0);
		return wide(USED[k], text + (left > 0 ? ` e mais ${fmt(left)}` : ''));
	});
	if (used.length) out.push({ title: 'Usado em', rows: used });
	if (e.gear && e.item.type !== 10) {
		const now = [], later = [], max = maxLv(e);
		for (const p of chars()) {
			const f = fitOf(e, p);
			if (!f || (max && p.lv > max)) continue;
			(f & 1 && p.lv >= e.lv ? now : later).push(p.name);
		}
		const rows = [now.length && wide('Já pode', now.join(', ')), later.length && wide('Mais tarde', later.join(', '))].filter(Boolean);
		if (rows.length) out.push({ title: 'Seus personagens', rows });
	}
	if (e.copies) out.push({ title: 'Cópias', rows: [wide('Juntas aqui', `${fmt(e.copies.length)} com afixos diferentes; ao mover, você escolhe qual`)] });
	const at = spots(e);
	out.push({ title: 'Onde está', rows: at.slice(0, 7).map(([k, v]) => ({ icon: placeIcon(k, true), label: placeName(k), value: fmt(v.n) })), more: at.length > 7 ? `e mais ${at.length - 7} lugares` : '' });
	return out;
}
function hover(box, find, options) {
	let cur = null;
	const off = () => { if (cur) { cur = null; ItemTooltip.hide(); } };
	box.addEventListener('mouseover', event => {
		const el = event.target.closest?.('.islot');
		if (el === cur) return;
		cur = el && box.contains(el) ? el : null;
		const item = cur && !drag && find(cur);
		if (item) ItemTooltip.show(item, event.clientX, event.clientY, options(cur)); else ItemTooltip.hide();
	});
	box.addEventListener('mousemove', event => { if (cur) ItemTooltip.move(event.clientX, event.clientY); });
	for (const t of ['mouseleave', 'mousedown', 'contextmenu', 'scroll', 'dragstart']) box.addEventListener(t, off, true);
}

// ---------------------------------------------------------------- mover
/** Pega `n` unidades das linhas, na ordem delas (primeiro de onde tem mais). */
function pick(rows, n = Infinity) {
	const out = [];
	for (const r of rows) { if (n <= 0) break; const q = Math.min(n, r.n); out.push({ ...r, n: q }); n -= q; }
	return out;
}
const queue = [], flying = new Set();   // Ctrl+clique em vários seguidos: o que chega durante um pedido vai no próximo, sem repetir linha
async function run(dest, rows) {
	const id = r => `${r.place}:${r.key}`;
	rows = rows.filter(r => !flying.has(id(r)));
	if (!rows.length) return;
	if (!busy && KafraLote.busy()) { toast('A Kafra ainda está movendo itens; espere terminar.', 'warn'); return; }
	rows.forEach(r => flying.add(id(r)));
	if (busy) { const last = queue[queue.length - 1]; if (last?.dest === dest) last.rows.push(...rows); else queue.push({ dest, rows }); return; }
	busy = true;
	syncMarks();
	for (let job = { dest, rows }; job; job = queue.shift()) {
		try {
			const r = await Tudo.move(job.dest, job.rows);
			if (r.n) marks.clear();
			toast(r.text, r.n ? 'ok' : 'warn', r.undo ? { label: 'Desfazer', run: undo } : null);
		} catch (e) { toast(e.message, 'bad'); }
	}
	flying.clear();
	busy = false;
	draw();
}
async function undo() {
	if (busy) return;
	busy = true;
	syncMarks();
	try { toast(await Tudo.undo()); } catch (e) { toast(e.message, 'bad'); }
	busy = false;
	draw();
}
/** O que sai de cada entrada para `dest`, no lugar aberto: para um depósito ou para a casa, a Kafra; da mochila, só quando o item não está na Kafra. */
function rowsTo(e, dest, src = prefs.src) {
	const l = mine(e, src).filter(r => r.place !== dest);
	if (dest === 'm') return l.filter(r => r.place[0] !== 'm');
	const kafra = l.filter(r => r.place[0] === 'k');
	return kafra.length ? kafra : l.filter(r => r.place[0] === 'm');
}
const marked = () => shown.filter(e => marks.has(e.key));
function toDest(list, dest) {
	const many = list.filter(e => e.copies);
	if (many.length) { openPick(many, dest, list.filter(e => !e.copies)); return; }
	const rows = list.flatMap(e => rowsTo(e, dest));
	if (rows.length) run(dest, rows);
	else toast(list.length === 1 ? (mine(list[0], prefs.src).length ? `Já está ${dest === 'm' ? 'na sua Mochila' : 'nesse depósito'}.` : `${why(list[0])}.`) : 'Nada disso pode ir para lá.', 'warn');
}
// ---------------------------------------------------------------- escolher a cópia
/** As peças de verdade por trás dos quadrinhos juntos, uma por uma, para escolher quais vão para `dest`. `rest` = os outros marcados, que vão junto. */
function openPick(list, dest, rest = []) {
	const tiles = [];
	for (const f of list) for (const e of f.copies) {
		const can = new Set(mine(e, prefs.src).filter(r => r.place !== dest && (dest === 'm' ? r.place[0] !== 'm' : r.place[0] !== 'c')).map(r => `${r.place}:${r.key}`));
		for (const [k, v] of spots(e, prefs.src)) for (const r of v.rows) tiles.push({ key: `${k}:${r.key}`, e, place: k, row: { place: k, key: r.key, id: r.id, n: r.n }, worn: !!(r.marks & VESTIDO), can: can.has(`${k}:${r.key}`) });
	}
	tiles.sort((a, b) => b.can - a.can || a.e.id - b.e.id || a.e.lv - b.e.lv || collator.compare(a.e.key, b.e.key));
	choice = { tiles, dest, rest, on: new Set() };
	const to = dest === 'm' ? 'Tirar para a Mochila' : dest === 'a' ? 'Levar para a casa' : `Mandar para ${placeName(dest)}`;
	set($('.td-pick-title'), list.length === 1 ? `${to}: qual ${list[0].name}?` : `${to}: quais cópias?`);
	set($('.td-pick-note'), `Clique marca; duplo clique já move só aquela.${rest.length ? ` Também ${rest.length === 1 ? 'vai o outro item marcado' : `vão os outros ${fmt(rest.length)} itens marcados`}.` : ''}`);
	$('.td-pickbox').hidden = false;
	picker.set(tiles);
	syncPick();
	$('.td-pickgrid').focus({ preventScroll: true });
}
function syncPick() {
	const n = choice.on.size, free = choice.tiles.filter(t => t.can).length;
	set($('.td-pick-n'), `${fmt(n)} de ${count(free, 'cópia', 'cópias')}`);
	$('.td-pick-ok').disabled = !n;
	$('.td-pick-all').disabled = n === free;
	$('.td-pick-none').disabled = !n;
	picker.sync();
}
function closePick() {
	if (!choice) return;
	choice = null;
	ItemTooltip.hide();
	$('.td-pickbox').hidden = true;
	picker.set([]);
}
function okPick(only = null) {
	const { tiles, dest, rest, on } = choice, rows = (only ? [only] : tiles.filter(t => on.has(t.key))).map(t => t.row);
	if (!rows.length) return;
	if (!only) rows.push(...rest.flatMap(e => rowsTo(e, dest)));
	closePick();
	run(dest, rows);
}
function makePick(t) {
	const icon = placeIcon(t.place);
	icon.dataset.k = t.place;
	const box = ItemTile.create(t.e.item, { count: 0, level: t.e.lv, less: t.e.less, worn: t.worn, where: icon, far: !t.can }, PLAIN);
	box.classList.add('td-it');
	box.__t = t;
	return box;
}

function askQty(title, max, done) {
	asking = { max, done };
	set($('.td-qty-title'), title);
	set($('.td-qty-of'), `de ${fmt(max)}`);
	const q = $('.td-qty');
	q.max = String(max);
	q.value = String(max);
	$('.td-qtybox').hidden = false;
	q.focus({ preventScroll: true });
	q.select();
}
function okQty() {
	const a = asking, n = Math.min(a?.max || 0, Number($('.td-qty').value) || 0);
	$('.td-qtybox').hidden = true;
	asking = null;
	if (n > 0) a.done(n);
}
const pageEntries = (not, go) => [...Paginas.order().map(n => `k${n}`)].filter(k => place(k)).map(k => {
	const p = place(k), full = p.used >= p.max;
	return { label: placeName(k), item: Paginas.icon(p.id) || undefined, note: `${fmt(p.used)}/${fmt(p.max)}`, disabled: k === not, hint: k === not ? 'Já está aí' : full ? 'Sem vaga: só soma em pilha que já existe lá' : '', action: () => go(k) };
});

// ---------------------------------------------------------------- menus
/** Clique direito num dos marcados (#1693): só o que serve para todos. O resto (sempre guardar em, copiar) vem do registro do ItemMenu. */
function openMarked(event, many) {
	const can = dest => many.filter(e => rowsTo(e, dest).length).length, out = can('m'), home = can('a');
	const part = n => (n && n < many.length ? `${fmt(n)} de ${fmt(many.length)}` : ''), rest = n => (part(n) ? 'Os outros já estão lá ou estão com outro personagem' : '');
	ItemMenu.openMany(event, { items: many.map(e => e.item), host: win }, 'tudo', { antes: [
		{ label: 'Tirar para a Mochila', icon: '⬇', note: part(out), disabled: !out, hint: out ? rest(out) : 'Já estão na sua Mochila ou estão com outro personagem', action: () => toDest(many, 'm') },
		{ label: 'Levar para a casa', icon: '🏦', note: part(home), disabled: !home, hint: home ? 'Cada um vai para o depósito que o Organizar da Kafra usa para ele' : 'Nenhum deles pode sair de onde está', action: () => toDest(many, 'a') },
		{ label: 'Mandar para', icon: '📑', disabled: !home, submenu: pageEntries('', k => toDest(many, k)) },
	] });
}
function openMenu(event, e) {
	const many = marks.has(e.key) ? marked() : [];
	if (many.length > 1) { openMarked(event, many); return; }
	const free = rowsTo(e, 'm'), all = mine(e, prefs.src), total = free.reduce((n, r) => n + r.n, 0), no = why(e), from = [...new Set(free.map(r => r.place))];
	const kafra = rowsTo(e, 'a'), one = new Set(all.map(r => r.place)).size === 1 ? all[0].place : '';
	const move = [
		{ label: `Tirar para a Mochila${total > 1 ? ` (${fmt(total)})` : ''}`, icon: '⬇', disabled: !free.length, hint: free.length ? 'Também: duplo clique ou Ctrl+clique' : all.length ? 'Já está na sua Mochila' : no, action: () => toDest([e], 'm') },
		e.copies && { label: `Ver as ${fmt(qty(e, prefs.src))} cópias…`, icon: '▦', hint: 'Os afixos e o lugar de cada uma', action: () => openPick([e], 'm') },
		!e.copies && total > 1 && { label: 'Tirar quantidade…', icon: '⬇', action: () => askQty(`Tirar ${e.name}`, total, n => run('m', pick(free, n))) },
		!e.copies && from.length > 1 && { label: 'Tirar de', icon: '⬇', submenu: from.map(k => { const l = free.filter(r => r.place === k); return { label: placeName(k), item: k[0] === 'k' ? Paginas.icon(+k.slice(1)) || undefined : undefined, note: fmt(l.reduce((n, r) => n + r.n, 0)), action: () => run('m', l) }; }) },
		{ label: 'Levar para a casa', icon: '🏦', disabled: !kafra.length, hint: kafra.length ? 'O depósito que o Organizar da Kafra usa para este item' : no, action: () => toDest([e], 'a') },
		{ label: 'Mandar para', icon: '📑', disabled: !kafra.length, hint: kafra.length ? '' : no, submenu: pageEntries(one, k => toDest([e], k)) },
		globalThis.__kafraOrganizar?.menuEntry?.(e.item),
	];
	const at = spots(e).filter(([k]) => k !== prefs.src).slice(0, 8);
	const entries = [
		{ title: e.name },
		{ label: 'Ver detalhe', icon: '🔍', action: () => ItemMenu.showInfo(e.item, true) }, '-', ...move, '-',
		{ label: 'Mudar uso…', icon: '★', hint: 'Para que serve e em que seção ele aparece', action: () => openUse(e) },
		at.length > 0 && { label: 'Abrir o lugar', icon: '📍', submenu: at.map(([k, v]) => ({ label: placeName(k), note: fmt(v.n), action: () => goPlace(k[0] === 'c' ? `m${k.slice(1)}` : k) })) },
		...ItemMenu.extras(e.item, 'slot', 'meio'), ...ItemMenu.extras(e.item, 'slot', 'fim'),
	];
	PopupMenu.open(event.clientX, event.clientY, entries);
}
function sendMenu(event) {
	const list = marked();
	const r = event.target.getBoundingClientRect();
	PopupMenu.open(r.left, r.top, [{ title: `Mandar ${count(list.length, 'marcado', 'marcados')} para` }, ...pageEntries('', k => toDest(list, k))], { max: 460 });
}
function openUse(e) {
	usingItem = e;
	drawUse();
	$('.td-usebox').hidden = false;
}
function drawUse() {
	const e = usingItem, u = Uso.of(e.id, e.auto), home = Uso.home(e.id, e.auto);
	set($('.td-use-title'), `Mudar uso: ${Tudo.nameOf(e.id)}`);
	$('.td-uses').innerHTML = TABS.map(([, l, secs]) => `<h5>${esc(l)}</h5>` + secs.filter(s => s !== MANY).map(s => {
		const on = u.sec.includes(s), star = u.main ? u.main === s : home === s;
		return `<div class="rw"><label class="ui-check"><input type="checkbox" data-use="${s}" ${on ? 'checked' : ''}><i></i>${esc(SECAO[s])}</label><button class="st${star ? ' on' : ''}" data-main="${s}" ${on ? '' : 'disabled'} title="${star ? 'É o uso principal' : 'Tornar o uso principal'}">${star ? '★' : '☆'}</button></div>`;
	}).join('')).join('');
	$('.td-use-auto').disabled = !u.mine;
}
function goPlace(k) { prefs.src = k; save(); marks.clear(); draw(false); }

// ---------------------------------------------------------------- marcados
function syncMarks() {
	const n = marked().length;
	set($('.td-marked'), n ? count(n, 'marcado', 'marcados') : 'Nada marcado');
	const st = { all: !shown.length, none: !n, take: !n || busy, home: !n || busy, send: !n || busy, undo: busy || !KafraLote.canUndo(), recipe: busy || !globalThis.__kafraOrganizar?.guardarAgora };
	for (const [k, off] of Object.entries(st)) $(`[data-act="${k}"]`).disabled = off;
	grid?.sync();
}
function mark(e, event) {
	if (event.shiftKey && lastMark) {
		const a = shown.indexOf(lastMark), b = shown.indexOf(e);
		if (a >= 0 && b >= 0) shown.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => marks.add(x.key));
	} else if (marks.has(e.key)) marks.delete(e.key); else marks.add(e.key);
	lastMark = e;
	syncMarks();
}

// ---------------------------------------------------------------- minha mochila
const ownItem = r => r?.real || null;
function drawBag() {
	if (!win.__active || !prefs.bag || !bag) return;
	const own = place(`m${Tudo.me}`), rows = (own?.rows || []).filter(r => !(r.marks & VESTIDO));
	const cat = prefs.bagCat;
	bagShown = rows.filter(r => !cat || (cat === 'fav' ? r.marks & FAVORITO : categoryOf(r.real || r.make()) === cat));
	bag.set(bagShown, true);
	const w = Session.Entity?.weight || 0, max = Session.Entity?.max_weight || 0;
	set($('.td-bag-info'), `${count(rows.length, 'item', 'itens')} · peso ${fmt(w)} de ${fmt(max)}${max ? ` (${Math.round(w / max * 100)}%)` : ''}`);
}
function makeBag(r) {
	const item = ownItem(r) || r.make(), k = `${r.key}|${r.sig}`;
	let box = bagCells.get(k);
	if (!box) {
		box = ItemTile.create(item, {}, PLAIN);
		box.classList.add('td-it', 'item');
		box.draggable = true;
		bagCells.set(k, box);
	}
	box.__r = r;
	box.dataset.index = String(item.index ?? '');
	ItemTile.dress(box, item, { count: r.n, star: !!(r.marks & FAVORITO) });
	return box;
}
const bagRow = (r, n = r.n) => ({ place: `m${Tudo.me}`, key: r.key, id: r.id, n });
function store(r, dest = 'a', n = r.n) {
	if (r.marks & FAVORITO) { toast('Item favorito não vai para a Kafra: tire dos Favoritos antes.', 'warn'); return; }
	if (r.real && ItemMarks.isLocked(r.real)) { toast('Item travado: destrave antes de guardar.', 'warn'); return; }
	run(dest, [bagRow(r, n)]);
}
/** Ctrl+clique num item da Mochila do jogo (#1633): vai para o depósito aberto aqui; num lugar geral, para a casa dele. Loja e troca ganham; com a Kafra ou o carrinho abertos, a janela da frente. */
win.inventoryTransferPriority = 90;
win.receiveInventoryItemStack = function (item) {
	if (!this.__active || !Tudo.ready || !item?.ITID || item.index === undefined) return false;
	const dest = /^k\d/.test(prefs.src) ? prefs.src : 'a';
	for (const name of ['Storage', 'CartItems']) {
		const other = UIManager.getComponent?.(name);
		if (UiTheme.shown(other) && (dest === 'a' || UiTheme.inFront(other, this))) return false;
	}
	store(Tudo.rowOf(item), dest);
	return true;
};
function bagMenu(event, r) {
	const item = ownItem(r);
	if (!item) return;
	const no = r.marks & FAVORITO ? 'Item favorito' : ItemMarks.isLocked(item) ? 'Item travado' : '';
	ItemMenu.open(event, item, 'inventory', { antes: [
		{ label: 'Guardar na casa', icon: '🏦', disabled: !!no, hint: no || 'O depósito que o Organizar usa para este item (atalho: Ctrl+clique)', action: () => store(r) },
		{ label: 'Guardar em', icon: '📑', disabled: !!no, hint: no, submenu: pageEntries('', k => store(r, k)) },
		r.n > 1 && { label: 'Guardar só uma parte…', icon: '🏦', disabled: !!no, hint: no, action: () => askQty(`Guardar ${Tudo.nameOf(r.id)}`, r.n, n => store(r, 'a', n)) },
	].filter(Boolean) });
}

// ---------------------------------------------------------------- arrastar
const DRAG = 'application/x-ro-tudo';
function dragFrom(event, kind) {
	const box = event.target.closest?.('.td-it');
	if (!box) return;
	ItemTooltip.hide();
	const img = box.querySelector('img');
	const varios = kind === 'grid' && marks.has(box.dataset.key) ? marks.size : 1;
	if (varios > 1) { const f = DragLote.fantasma(img, varios); document.body.append(f); event.dataTransfer.setDragImage(f, 12, 12); setTimeout(() => f.remove()); }
	else if (img) event.dataTransfer.setDragImage(img, 12, 12);
	event.dataTransfer.setData(DRAG, kind);
	event.dataTransfer.effectAllowed = 'move';
	if (kind === 'bag') {   // da mochila: as outras janelas do jogo também aceitam, como se viesse do Inventário
		const item = ownItem(box.__r);
		drag = { kind, row: box.__r };
		if (item) event.dataTransfer.setData('Text', JSON.stringify(window._OBJ_DRAG_ = { type: 'item', from: 'Inventory', data: item }));
	} else drag = { kind, list: marks.has(box.dataset.key) && marks.size > 1 ? marked() : [box.__e] };
}
/** Onde dá para soltar: { el, dest }. */
function dropAt(event) {
	const t = event.target, pl = t.closest?.('.td-pl');
	const fromBag = drag?.kind === 'bag' || (!drag && /Inventory/.test(window._OBJ_DRAG_?.from || ''));
	if (pl && /^k\d/.test(pl.dataset.src)) return { el: pl, dest: pl.dataset.src };
	if (fromBag && t.closest?.('.td-grid')) return { el: $('.td-grid'), dest: /^k\d/.test(prefs.src) ? prefs.src : 'a' };
	if (drag?.kind === 'grid' && t.closest?.('.td-bag')) return { el: $('.td-bag-grid'), dest: 'm' };
	return null;
}
/** Onde um lote da Mochila ou da Kafra (#1629) cai: { el, dest } ou null. */
function loteAt(event, l) {
	const t = event.composedPath()[0], pl = t.closest?.('.td-pl'), st = l.from === 'Storage';
	if (pl) return /^k\d/.test(pl.dataset.src) ? { el: pl, dest: pl.dataset.src } : null;
	if (st && t.closest?.('.td-bag')) return { el: $('.td-bag-grid'), dest: 'm' };
	return t.closest?.('.td-grid') ? { el: $('.td-grid'), dest: /^k\d/.test(prefs.src) ? prefs.src : 'a' } : null;
}
function soltarLote(l, event) {
	const at = loteAt(event, l), st = UIManager.getComponent('Storage'), pag = `k${st?.stCurrentPage?.() || 1}`;
	undrop();
	const rows = l.from === 'Storage' ? DragLote.vivos(l, i => st?.getItemByIndex?.(i)).map(i => ({ place: pag, key: `s${i.index - 1}`, id: i.ITID, n: i.count || 1 }))
		: DragLote.vivos(l, i => Inventory.getItemByIndex(i)).map(i => Tudo.rowOf(i)).filter(r => r && !(r.marks & FAVORITO)).map(r => bagRow(r));
	if (!rows.length) toast('Esses itens já não estão lá.', 'warn');
	else if (at.dest === pag && l.from === 'Storage') toast('Os itens já estão nesse depósito.', 'warn');
	else run(at.dest, rows);
}
const undrop = () => $$('.drop').forEach(n => n.classList.remove('drop'));
function onDrop(event) {
	const at = dropAt(event), d = drag, out = window._OBJ_DRAG_;
	undrop();
	drag = null;
	if (later) setTimeout(() => fresh('all'));
	if (!at) return;
	const part = event.shiftKey;
	if (d?.kind === 'grid') {
		const e = d.list[0], rows = d.list.length === 1 && !e.copies ? rowsTo(e, at.dest) : null, max = rows?.reduce((n, r) => n + r.n, 0) || 0;
		if (part && max > 1) askQty(`Mover ${e.name}`, max, n => run(at.dest, pick(rows, n)));
		else toDest(d.list, at.dest);
		return;
	}
	const own = place(`m${Tudo.me}`), r = d?.row || (out?.from === 'Inventory' && own?.rows?.find(x => x.real?.index === out.data?.index && x.id === out.data?.ITID));
	if (!r) return;
	if (part && r.n > 1) askQty(`Guardar ${Tudo.nameOf(r.id)}`, r.n, n => store(r, at.dest, n));
	else store(r, at.dest);
}

// ---------------------------------------------------------------- janela
async function reload() {
	failed = '';
	Tudo.watchBag(() => !!win.__active);
	if (!Tudo.ready) draw();
	await loadRetry(() => Tudo.load(), { alive: () => win.__active, onFail: () => { failed = RETRY_TEXT; draw(); toast('O servidor não respondeu.', 'bad'); } });
}
win.setTransport = Tudo.setTransport;
win.open = function () { keepOpen = true; if (!this.__active) this.append(); else this.focus?.(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
/** Abre num lugar: 'k3' (depósito), 'm150001' (personagem), 'k:*', 'm:*' ou '*'. */
win.openAt = function (src) {
	prefs.src = src;
	S.sec = ''; S.q = '';
	prefs.tab = '*';
	marks.clear();
	const was = this.__active;
	this.open();
	$('.td-q').value = '';
	if (was) { draw(false); reload(); }
};
win.onTrocaPersonagem = function () { marks.clear(); bagCells.clear(); if (win.__active) reload(); };

/** Tipo <-> Uso: quem está em Todos continua em Todos; nas outras, volta para a aba em que aquela visão estava (sem nenhuma, Todos). */
function switchMode(mode) {
	if (prefs.tab !== '*' || autoTab) {
		lastTab[prefs.mode] = prefs.tab;
		prefs.tab = lastTab[mode] || '*';
		autoTab = prefs.tab === '*';
	}
	prefs.mode = mode;
}
function onClick(event) {
	const t = s => event.target.closest(s);
	let x;
	if (t('[data-close]') || event.target.classList.contains('ui-dialog')) { t('.ui-dialog').hidden = true; asking = null; closePick(); return; }
	if (t('.td-pickbox')) {
		if (t('.td-pick-ok')) okPick();
		else if (t('.td-pick-all')) { choice.tiles.forEach(c => { if (c.can) choice.on.add(c.key); }); syncPick(); }
		else if (t('.td-pick-none')) { choice.on.clear(); syncPick(); }
		return;
	}
	if ((x = t('[data-mode]'))) { if (prefs.mode !== x.dataset.mode) { switchMode(x.dataset.mode); S.sec = ''; save(); syncTools(); draw(false); } }
	else if ((x = t('[data-tab]'))) { prefs.tab = x.dataset.tab; autoTab = false; S.sec = ''; save(); draw(false); }
	else if ((x = t('[data-sec]'))) { S.sec = S.sec === x.dataset.sec ? '' : x.dataset.sec; draw(false); }
	else if (t('[data-open]')) { prefs.open = !prefs.open; save(); draw(); }
	else if ((x = t('[data-src]'))) goPlace(x.dataset.src);
	else if ((x = t('[data-main]'))) { Uso.setMain(usingItem.id, usingItem.auto, +x.dataset.main); drawUse(); }
	else if (t('.td-use-auto')) { Uso.reset(usingItem.id); drawUse(); }
	else if (t('.td-dep')) { prefs.dep = !prefs.dep; save(); syncTools(); grid.sync(); }
	else if (t('.td-join')) { prefs.join = !prefs.join; save(); marks.clear(); syncTools(); draw(); }
	else if (t('.td-bag-toggle')) { prefs.bag = !prefs.bag; save(); syncTools(); draw(); drawBag(); }
	else if (t('.td-qty-max')) { $('.td-qty').value = String(asking?.max || 0); }
	else if (t('.td-qty-ok')) okQty();
	else if (t('.td-fail')) reload();
	else if (t('.td-reload')) reload().then(() => { if (!failed) toast('Lido de novo.'); });
	else if (t('.td-help')) $('.td-helpbox').hidden = false;
	else if (t('.td-close')) win.close();
	else if ((x = t('[data-act]'))) ({
		all: () => { shown.forEach(e => marks.add(e.key)); syncMarks(); }, none: () => { marks.clear(); syncMarks(); }, take: () => toDest(marked(), 'm'), home: () => toDest(marked(), 'a'), send: () => sendMenu(event), undo,
		recipe: () => globalThis.__kafraOrganizar?.guardarAgora?.({ host: win, inventory: Inventory.getUI?.() || Inventory }),
	})[x.dataset.act]();
}
win.init = function () {
	const r = this.getRoot();
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.td-title');
	grid = VirtualList.attach(r.querySelector('.td-grid'), { h: STEP, w: STEP, key: e => e.key, make: makeCell, sync: syncCell, empty: emptyText, gap: GAP });
	const pg = r.querySelector('.td-pickgrid'), tOf = el => el?.closest?.('.td-it')?.__t;
	picker = VirtualList.attach(pg, { h: STEP, w: STEP, key: t => t.key, make: makePick, sync: (box, t) => box.classList.toggle('it-on', !!choice?.on.has(t.key)), empty: 'Nenhuma cópia.' });
	pg.addEventListener('click', event => { const t = tOf(event.target); if (!t) return; if (!t.can) { toast(`${why(t.e)}.`, 'warn'); return; } if (!choice.on.delete(t.key)) choice.on.add(t.key); syncPick(); });
	pg.addEventListener('dblclick', event => { const t = tOf(event.target); if (t?.can) okPick(t); });
	pg.addEventListener('contextmenu', event => { const t = tOf(event.target); if (!t) return; event.preventDefault(); event.stopImmediatePropagation(); ItemMenu.showInfo(t.e.item, true); }, true);
	hover(pg, el => el.__t?.e.item, el => ({ rows: () => tipRows(el.__t.e) }));
	bag = VirtualList.attach(r.querySelector('.td-bag-grid'), { h: STEP, w: STEP, key: x => x.key, make: makeBag, empty: 'Nada aqui.' });
	r.querySelector('.td-bag-cat').innerHTML = [['', 'Tudo'], ...TIPO, ['fav', 'Favoritos']].map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
	const g = r.querySelector('.td-grid'), b = r.querySelector('.td-bag-grid'), eOf = el => el?.closest?.('.td-it')?.__e, rOf = el => el?.closest?.('.td-it')?.__r;

	// "ver todos os N" mora no título do grupo, que fecha no clique: resolve antes
	g.addEventListener('click', event => {
		const x = event.target.closest('[data-go]');
		if (!x) return;
		event.stopPropagation();
		const [kind, v] = x.dataset.go.split(/\|(.*)/s);
		if (kind === 'src') goPlace(v[0] === 'c' ? `m${v.slice(1)}` : v);
		else { if (uso()) prefs.tab = Uso.tabOf(Number(v)); S.sec = v; save(); draw(false); }
	}, true);
	g.addEventListener('click', event => { const e = eOf(event.target); if (!e) return; if (event.ctrlKey) toDest([e], 'm'); else mark(e, event); });
	g.addEventListener('dblclick', event => { const e = eOf(event.target); if (e && !event.ctrlKey && !event.shiftKey) toDest([e], 'm'); });
	b.addEventListener('click', event => { const x = rOf(event.target); if (x && event.ctrlKey) store(x); });
	b.addEventListener('dblclick', event => { const item = ownItem(rOf(event.target)); if (item && !event.ctrlKey) (Inventory.getUI?.() || Inventory).useItem?.(item); });
	// antes do clique direito do próprio slot
	g.addEventListener('contextmenu', event => { const e = eOf(event.target); if (!e) return; event.preventDefault(); event.stopImmediatePropagation(); if (event.shiftKey) ItemMenu.showInfo(e.item, true); else openMenu(event, e); }, true);
	b.addEventListener('contextmenu', event => { const x = rOf(event.target); if (!x) return; event.preventDefault(); event.stopImmediatePropagation(); if (event.shiftKey) ItemMenu.showInfo(ownItem(x) || x.make(), true); else bagMenu(event, x); }, true);
	hover(g, el => el.__e?.item, el => ({ rows: () => tipRows(el.__e) }));
	hover(b, el => ownItem(el.__r) || el.__r?.make(), el => ({ note: `Quantidade: ${fmt(el.__r?.n)}` }));

	let base = new Set();
	AreaSelect.attach(g, { item: '.td-it, .ui-vgroup', dentro: (...a) => grid.area(...a), comeca: () => { base = new Set(marks); lastMark = null; },
		muda: (list, modo) => {
			marks.clear();
			if (modo !== 'troca') base.forEach(k => marks.add(k));
			for (const e of list) if (modo === 'tira') marks.delete(e.key); else marks.add(e.key);
			syncMarks();
		} });
	DragLote.destino(this, { de: ['Inventory', 'Storage'], soltar: soltarLote, aceita: (l, event) => (loteAt(event, l) ? '' : 'Solte num depósito da lista ou na grade.'),
		marca: event => { undrop(); if (event) loteAt(event, window._OBJ_DRAG_)?.el.classList.add('drop'); } });
	g.addEventListener('dragstart', event => dragFrom(event, 'grid'));
	b.addEventListener('dragstart', event => dragFrom(event, 'bag'));
	r.addEventListener('dragend', () => { drag = null; delete window._OBJ_DRAG_; undrop(); if (later) fresh('all'); });
	// nada solto em cima desta janela chega ao mapa: lá, item solto cai no chão
	this._host.addEventListener('dragover', event => { event.preventDefault(); event.stopImmediatePropagation(); });
	this._host.addEventListener('drop', event => { event.preventDefault(); event.stopImmediatePropagation(); });
	r.addEventListener('dragover', event => { const at = dropAt(event); if (!at?.el.classList.contains('drop')) { undrop(); at?.el.classList.add('drop'); } event.preventDefault(); });
	r.addEventListener('drop', event => { event.preventDefault(); onDrop(event); });

	r.addEventListener('click', onClick);
	r.addEventListener('change', event => {
		const n = event.target;
		if (n.dataset.use) { if (!Uso.toggle(usingItem.id, usingItem.auto, +n.dataset.use)) toast('Precisa de ao menos um uso: voltou ao automático.', 'warn'); drawUse(); }
		else if (n.classList.contains('td-group')) { prefs.group = n.value; save(); draw(false); }
		else if (n.classList.contains('td-order')) { prefs.order = n.value; save(); draw(false); }
		else if (n.classList.contains('td-bag-cat')) { prefs.bagCat = n.value; save(); drawBag(); }
		else if (n.classList.contains('td-char')) { prefs.char = Number(n.value) || 0; if (!prefs.char && /^(now|\d+)$/.test(prefs.when)) prefs.when = ''; save(); draw(false); }
		else if (n.classList.contains('td-when')) { const [lo, hi] = range(); prefs.when = n.value; if (n.value === 'faixa') { prefs.lo = lo; prefs.hi = hi === 999 ? 0 : hi; } save(); draw(false); }
	});
	let typing = 0;
	const soon = fn => { clearTimeout(typing); typing = setTimeout(() => { if (win.__active) fn(); }, 160); };
	r.querySelector('.td-q').addEventListener('input', event => { const v = Tudo.fold(event.target.value.trim()); soon(() => { S.q = v; draw(false); }); });
	for (const [cls, k] of [['.td-lo', 'lo'], ['.td-hi', 'hi']]) r.querySelector(cls).addEventListener('input', event => {   // mexeu no número: vira faixa
		const [lo, hi] = range(), v = Number(event.target.value.replace(/\D/g, '')) || 0;
		if (prefs.when !== 'faixa') { prefs.lo = lo; prefs.hi = hi === 999 ? 0 : hi; prefs.when = 'faixa'; }
		prefs[k] = v;
		save();
		soon(() => draw(false));
	});
	UiTheme.numMask(r.querySelector('.td-qty'), { min: 1 });
	r.addEventListener('keydown', event => {
		if (event.target.classList?.contains('td-qty') && event.key === 'Enter') okQty();
		if (choice && event.key === 'Enter' && event.target.classList?.contains('td-pickgrid')) okPick();
		if (event.target.matches('input, select') && event.key !== 'Escape') event.stopPropagation();
	});

	const frame = () => r.querySelector('#TudoWindow'), sized = () => { if (!win.__active) return; bagWidth(); grid.paint(); bag.paint(); };
	resizer = WinResize.attach(this, { box: frame, prefs, min: { w: 1120, h: 520 }, onResize: sized });
	maxer = WinMax.attach(this, { box: frame, prefs, restore: () => resizer.apply(), onChange: sized });
	const bar = r.querySelector('.td-split');
	bar.addEventListener('pointerdown', event => {
		if (event.button !== 0) return;
		event.preventDefault();
		const scale = this._host.getBoundingClientRect().width / this._host.offsetWidth || 1, x0 = event.clientX, w0 = r.querySelector('.td-bag').offsetWidth;
		try { bar.setPointerCapture(event.pointerId); } catch { /* ponteiro sintético */ }
		bar.classList.add('on');
		const move = ev => { prefs.bagW = Math.max(BAG_MIN, Math.round(w0 - (ev.clientX - x0) / scale)); sized(); };
		const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up); bar.classList.remove('on'); prefs.bagW = r.querySelector('.td-bag').offsetWidth; save(); };
		bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
	});
	keyControl = mountHotkeyControl({ root: r, record: r.querySelector('.td-key'), clear: r.querySelector('.td-key-clear'), theme: 'dark', get: hotkey.key, set: hotkey.set });
	syncTools();
};
win.onAppend = function () { resizer?.apply(); maxer?.apply(); syncTools(); draw(false); drawBag(); reload(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const open = $$('.ui-dialog').find(d => !d.hidden);
	if (open) { open.hidden = true; asking = null; closePick(); } else if (marks.size) { marks.clear(); syncMarks(); } else this.close();
	return false;
};
win.onRemove = function () {
	keyControl?.cancel?.();
	ItemTooltip.hide();
	drag = null;
	closePick();
	$$('.ui-dialog').forEach(d => { d.hidden = true; });
	if (!maxer?.on()) { prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; }
	save();
};

function fresh(what) {
	if (!win.__active) return;
	if (drag) { later = true; return; }   // a célula arrastada não pode sair da página no meio do arrasto
	later = false;
	if (what === 'pages') { draw(); return; }
	if (what === 'all') {   // célula de item que não existe mais
		failed = '';
		const live = new Set(Tudo.entries);
		for (const [k, b] of cells) if (!live.has(b.__e) && !b.__e.copies) cells.delete(k);
		bagCells.clear();
	}
	draw();
	if (what !== 'uso') drawBag();
}
Tudo.onChange(fresh);
ItemMarks.onChange(() => { if (win.__active) { drawBag(); draw(); } });

icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
icon.onAppend = function () { if (keepOpen && !win.__active) win.open(); };
globalThis.__tudoWindow = win;
export const tudoIcon = UIManager.addComponent(icon);
const hotkey = Hotkeys.register({
	id: 'tudo.open', label: 'Abrir Tudo que eu tenho', module: 'Tudo que eu tenho', group: 'midgard', icon: tudoIcon,
	legacy: { prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});

export default UIManager.addComponent(win);
