/**
 * Filtro de Loot (épico 48, #881, #883, #884, #885): o widget e a parte compartilhada com a janela (regras, sessão, menus).
 *
 * Prévia aprovada: ro-source/docs/lootfiltro/preview.html. Janela: LootFiltroWindow.js. Instalado por scripts/mochila/lootfiltro.py.
 * Servidor: módulo Midgard `lootfiltro` (third-party/midgard/.../lootfiltro.hpp), pela ponte @lootfui:
 *   get · set <id> <mapa> take|here|never|hard|soft · del <id> <mapa|*> · on 0|1 · opt <chave> <n> · sub 0|1 · sess · hist · clearhist · info <ids>
 *   @@event lootf {"d":[["mapa",id,vezes,zeny],...]} | {"p":[[id,"mapa","motivo",afixo,valor],...]}
 * Regras e opções são da conta (no servidor). Tamanho, lado da barra e opções visuais do widget ficam no Preferences.
 * Os drops de cada mapa vêm do WorldData (o mesmo @atlasui map do Atlas, com a chance já com os bônus).
 *
 * Widget: barra fora do painel, como a do Grupo (automática pela metade da tela, em cima ou embaixo), que some sem o mouse
 * (no toque acende por 4 s); sem o mouse o fundo e o rodapé viram vidro e os slots continuam opacos. Arrasta por qualquer
 * parte (6 px de folga; o clique do fim do arrasto é engolido); arrastando pela barra, ela fica embaixo do cursor quando
 * troca de lado. Redimensiona pelas bordas de fora em saltos de slot (como o Contador de Loot); "+N" no último slot.
 *
 * Desempenho (DESEMPENHO.md): o servidor junta os eventos em 1 s e só manda com o widget visível; cada slot guarda a chave do
 * que mostra e só mexe no DOM quando ela muda; nenhum timer além do aceso por toque.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import DB from 'DB/DBManager.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import Session from 'Engine/SessionStorage.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import WindowPlace from 'UI/WindowPlace.js';
import css from './LootFiltro.css?raw';

const CMD = 'lootfui';
const CELL = 40;
const LIM = { c: [2, 16], r: [1, 10] };
export const prefs = Preferences.get('LootFiltro', {
	open: true, c: 5, r: 2, lado: 'auto', baixo: false, hide: true, glass: true, ord: 'n', zero: true, flash: true, more: true,
	aviso: 'sempre', avisoWidget: true,
}, 1.0);
const save = () => prefs.save();

export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const fmt = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
const fmtN = n => n < 10000 ? String(n) : n < 1e6 ? (Math.floor(n / 100) / 10).toString().replace('.', ',') + 'k' : (Math.floor(n / 1e5) / 10).toString().replace('.', ',') + 'M';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const curMap = () => String(MapRenderer.currentMap || '').replace(/\.gat$/i, '');
export const mapLabel = id => WorldData.mapInfo(id)?.display || DB.getMapName(`${id}.rsw`, '') || id;
/** Tipo do item no servidor (item_db) -> grupo (o mesmo do Atlas). */
export const kindOf = type => type === 6 ? 'card' : [4, 5, 8, 12].includes(type) ? 'equip' : [0, 2, 11, 18].includes(type) ? 'use' : 'etc';

// ---------------------------------------------------------------- estado (do servidor)
let ask = null, readyAt = 0, subbed = null, loadedGid = 0;
export const S = { loaded: false, on: true, tier: 2, pin: false, chat: false, days: 30, never: new Set(), hard: new Set(), canHard: false, maps: new Map() };
/** Contagem da sessão do personagem: `mapa|id` -> { map, id, n, z, at (ms) }. */
export const sess = new Map();
/** Preço de venda ao NPC (com Overcharge) e tipo: id -> { npc, type }. */
export const info = new Map();
const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(what, key) { for (const fn of listeners) { try { fn(what, key); } catch (e) { console.error('[LootFiltro]', e); } } }

export async function req(line, timeout = 9000) {
	if (!ask) throw new Error('Servidor indisponível.');
	const text = String(await ask(CMD, line, timeout)), cut = text.indexOf('|');
	const kind = cut < 0 ? text : text.slice(0, cut), body = cut < 0 ? '' : text.slice(cut + 1);
	if (kind !== 'ok') throw new Error(body || 'O servidor não reconheceu o pedido do Filtro de Loot.');
	return body && (body[0] === '{' || body[0] === '[') ? JSON.parse(body) : body;
}
export const hasTransport = () => !!ask;
function take(d) {
	S.on = !!d.on; S.tier = Number(d.tier) || 0; S.pin = !!d.pin; S.chat = !!d.chat; S.days = Number(d.days) || 0;
	S.never = new Set((d.g || []).map(Number));
	S.hard = new Set((d.h || []).map(Number));   // os do "nunca" que nem o afixo salva (#1325)
	S.canHard = Array.isArray(d.h);              // servidor de antes da #1325 não manda
	S.maps = new Map((d.m || []).map(([map, list]) => [map, new Map(list.map(([id, k]) => [Number(id), Number(k)]))]));
	S.loaded = true;
	loadedGid = Session.GID;
	rebuild(); emit('rules');
}
export async function loadRules() { take(await req('get')); }
export async function setRule(id, map, to) { take(await req(`set ${id} ${map} ${to}`)); }
export async function delRule(id, map) { take(await req(`del ${id} ${map}`)); }
/** Tira toda regra do item: "Nunca", as exceções e os "Não aqui" de qualquer mapa. Volta a ser pego em todo mapa. */
export async function clearRules(id) {
	id = Number(id);
	for (const [map, r] of [...S.maps]) if (r.get(id) === 2) await delRule(id, map);
	if (S.never.has(id) || allowedIn(id).length) await delRule(id, '*');
}
/** O item tem alguma regra (em qualquer mapa)? */
export const hasRules = id => S.never.has(Number(id)) || [...S.maps.values()].some(r => r.has(Number(id)));
/** Afixos que salvam um item filtrado, conforme as proteções ligadas ('' = nenhum). Ex.: "afixo Incomum ou melhor". */
const TIERS = ['', 'Comum', 'Incomum', 'Raro', 'Épico'];
export function savedBy() {
	const g = globalThis.__itemGuard, own = !!g && (!!(g.perfectBits?.() & g.LOOT) || !!g.affixRules?.().some(r => r.mods & g.LOOT));
	return [S.tier > 0 && `afixo ${TIERS[S.tier]}${S.tier < 4 ? ' ou melhor' : ''}`, own && (S.tier > 0 ? 'protegido' : 'afixo protegido ou perfeito')].filter(Boolean).join(', ou ');
}
/** O item pode cair com afixo? (só equipamento; tipo ainda não lido = talvez) */
export const mayAffix = (id, type) => { const t = type ?? info.get(Number(id))?.type; return t == null || kindOf(t) === 'equip'; };
/** Texto do aviso ao marcar "Nunca": diz quando o item ainda passa por ter afixo. */
export const neverText = id => S.hard.has(Number(id)) ? 'nunca mais é pego, mesmo com afixo.' : mayAffix(id) && savedBy() ? `nunca é pego, só com ${savedBy()}.` : 'nunca mais é pego.';
export async function setOn(on) { take(await req(`on ${on ? 1 : 0}`)); }
export async function setOpt(key, v) { take(await req(`opt ${key} ${Number(v) || 0}`)); }

/** Estado do item no mapa: 'take' (pega), 'here' (não pega só ali) ou 'never' (todo mapa). */
export function stateOf(id, map) {
	const k = S.maps.get(map)?.get(Number(id));
	if (k === 3) return 'take';
	if (k === 2) return 'here';
	return S.never.has(Number(id)) ? 'never' : 'take';
}
/** O item está liberado em algum mapa (exceção a um "nunca")? -> lista de mapas. */
export function allowedIn(id) {
	const out = [];
	for (const [map, r] of S.maps) if (r.get(Number(id)) === 3) out.push(map);
	return out;
}

/** Drops do mapa (WorldData): [{ it, per (por 100 abates), from: [[monstro, chance 0,001%]], type }] ou null (pede). */
const toDrops = d => d ? d.drops.map(([it, per, from, type]) => ({ it, per: per / 1000, from, type })) : null;
export function dropsOf(map, now = true) { return toDrops(WorldData.mapDetail(map, () => true, now)); }
export const isCard = (id, type) => (type ?? info.get(Number(id))?.type) === 6;
/** Itens do mapa que o filtro tira (sem as cartas). null = drops ainda chegando. */
export function filteredOn(map) {
	const d = dropsOf(map);
	return d ? d.filter(x => x.type !== 6 && stateOf(x.it, map) !== 'take').map(x => x.it) : null;
}
/** Quantos o filtro tira no mapa, sem pedir nada ao servidor: mapa ainda não lido conta só as regras próprias dele (lista de mapas). */
export function filteredCount(map) {
	const d = WorldData.mapPeek(map);
	return d ? d.drops.filter(([it, , , type]) => type !== 6 && stateOf(it, map) !== 'take').length : [...(S.maps.get(map)?.values() || [])].filter(k => k === 2).length;
}

let infoWant = new Set(), infoTimer = 0;
/** Pede o preço/tipo dos que faltam (juntados em 80 ms). */
export function wantInfo(ids) {
	for (const id of ids) if (!info.has(Number(id))) infoWant.add(Number(id));
	if (!infoWant.size || infoTimer || !ask) return;
	infoTimer = setTimeout(async () => {
		const list = [...infoWant].slice(0, 600);
		infoWant = new Set([...infoWant].slice(600));
		infoTimer = 0;
		try {
			const d = await req(`info ${list.join(',')}`);
			for (const [id, npc, type] of d.d || []) info.set(Number(id), { npc: Number(npc), type: Number(type) });
			emit('info');
		} catch { /* troca de mapa: pede de novo na próxima vez */ }
		if (infoWant.size) wantInfo([]);
	}, 80);
}

// ---------------------------------------------------------------- outros módulos (Auto Sell, Auto Store, Reciclagem)
const MODS = [
	['autosell', 'Auto Sell', '💰', () => globalThis.__autoSellWindow, w => id => w.editFor({ ITID: id, IsIdentified: 1 })],
	['autostore', 'Auto Store', '📦', () => globalThis.__autoStoreWindow, w => id => w.editFor(id, 'Inventory')],
	['recycle', 'Reciclagem', '♻', () => globalThis.__reciclagemWindow, w => id => w.editRule(id)],
];
const modCache = new Map();   // id -> { at, d: { autosell, autostore, recycle } }
/** Regra do item em cada módulo ({ autosell: 'texto' | '' ... }) ou null (pede; avisa com emit('mods', id)). */
export function modsOf(id) {
	id = Number(id);
	const c = modCache.get(id);
	if (c && (c.d || Date.now() - c.at < 5000) && Date.now() - c.at < 60000) return c.d;
	modCache.set(id, { at: Date.now(), d: c?.d || null });
	Promise.all(MODS.map(([k, , , win]) => Promise.resolve(win()?.ruleFor?.(id)).then(t => [k, t || '']).catch(() => [k, ''])))
		.then(list => { modCache.set(id, { at: Date.now(), d: Object.fromEntries(list) }); emit('mods', id); });
	return c?.d || null;
}
export function forgetMods(id) { modCache.delete(Number(id)); }
export const MOD_LIST = MODS.map(([k, n, icon, win, open]) => ({ k, n, icon, has: () => !!win()?.editFor || !!win()?.editRule, open: id => { const w = win(); if (w) open(w)(Number(id)); forgetMods(id); } }));
function modsEntries(id) {
	const m = modsOf(id);
	return MOD_LIST.map(x => ({
		label: `${x.n}: ${m ? (m[x.k] ? 'editar regra' : 'criar regra') : 'regra…'}`, icon: x.icon, disabled: !x.has(),
		hint: m ? (m[x.k] ? `✓ ${m[x.k]}` : 'sem regra') : 'lendo…', action: () => x.open(id),
	}));
}

// ---------------------------------------------------------------- menu de item (widget, janela, Contador de Loot, Atlas, Mochila)
async function act(job, ok) {
	try { await job(); if (ok) notice(typeof ok === 'function' ? ok() : ok); } catch (e) { notice(String(e?.message || e), true); }
}
function notice(text, bad = false) {
	const w = globalThis.__lootFiltroWindow;
	if (w?.__active) w.toast(text, bad ? 'bad' : 'ok');
	else NotifyCenter.aviso({ icon: bad ? '⚠' : '⛔', title: 'Filtro de Loot', text });
}
/**
 * Entradas do Filtro de Loot para um item (sem título). `map` = mapa da regra (padrão: o atual); `card` = já se sabe que é carta.
 * Outras janelas chamam por globalThis.__lootFiltro.menu(id, mapa, carta).
 */
export function menu(id, map = curMap(), card = undefined, { mods = true } = {}) {
	id = Number(id);
	if (!id) return [];
	if (card ?? isCard(id)) return [{ label: 'Filtro de Loot: carta sempre passa', icon: '🃏', disabled: true }];
	if (!S.loaded) loadRules().catch(() => {});
	const st = stateOf(id, map), nm = mapLabel(map), name = itemName(id), exc = S.maps.get(map)?.get(id) === 3;
	// "Voltar a pegar" tira a regra (pedido do usuário); liberar só um mapa é uma ação separada, com o nome dizendo isso
	const out = [
		(st === 'never' || exc) && { label: 'Voltar a pegar em todo mapa', icon: '↺', hint: 'Tira a regra deste item', action: () => act(() => clearRules(id), `${name}: regra tirada, volta a ser pego em todo mapa.`) },
		st === 'never' && { label: `Liberar só em ${nm}`, icon: '✓', hint: 'Continua "Nunca" nos outros mapas', action: () => act(() => setRule(id, map, 'take'), `${name}: liberado só em ${nm}.`) },
		exc && { label: `Tirar a exceção de ${nm}`, icon: '✕', hint: 'Volta a valer o "Nunca" aqui', action: () => act(() => delRule(id, map), `${name}: volta a ser filtrado em ${nm}.`) },
		st === 'here' && { label: `Voltar a pegar em ${nm}`, icon: '↺', action: () => act(() => setRule(id, map, 'take'), `${name}: volta a ser pego em ${nm}.`) },
		st !== 'here' && { label: `Não pegar em ${nm}`, icon: '⛔', action: () => act(() => setRule(id, map, 'here'), `${name}: não é mais pego em ${nm}.`) },
		st !== 'never' && { label: 'Nunca pegar (todo mapa)', icon: '⛔', action: () => act(() => setRule(id, map, 'never'), () => `${name}: ${neverText(id)}`) },
		S.canHard && mayAffix(id) && !exc && !S.hard.has(id) && { label: 'Nunca mesmo (nem com afixo)', icon: '⛔', hint: 'As proteções de afixo não valem para este item', action: () => act(() => setRule(id, map, 'hard'), `${name}: nunca mais é pego, mesmo com afixo.`) },
		S.hard.has(id) && { label: 'Deixar passar com afixo', icon: '✓', hint: 'Continua "Nunca", mas as proteções de afixo voltam a valer', action: () => act(() => setRule(id, map, 'soft'), () => `${name}: ${neverText(id)}`) },
	];
	if (mods) out.push('-', { title: 'Outros módulos' }, ...modsEntries(id));
	out.push('-', { label: 'Abrir no Filtro de Loot', icon: '⚙', action: () => openWindow('map', { map, id }) });
	return out;
}
export function openWindow(tab, opts) { globalThis.__lootFiltroWindow?.show?.(tab, opts); }

// ---------------------------------------------------------------- widget
const widget = new GUIComponent('LootFiltro', css);
widget.render = () => '<div id="LootFiltro" class="ui-widget" hidden></div>';
widget.needFocus = false;
const box = () => widget.getRoot()?.querySelector('#LootFiltro');
export const visible = () => !!prefs.open;
/** Tamanho em que o widget é desenhado (#1753): divide o que vai para dentro dele. O left/top do host é em pixels da tela, não se divide. */
const uiScale = () => { const h = widget._host; return h?.offsetWidth ? h.getBoundingClientRect().width / h.offsetWidth : 1; };
const ladoFixo = () => (prefs.lado === 'cima' || prefs.lado === 'baixo' ? prefs.lado : '');
let built = '', byId = new Map(), moreEl = null, spare = [];

/** Itens do mapa atual no widget: os filtrados (com ou sem contagem) e os que o filtro tirou aqui nesta sessão. */
function list() {
	const map = curMap(), ids = new Set(filteredOn(map) || []);
	for (const e of sess.values()) if (e.map === map && e.n > 0) ids.add(e.id);
	const c = id => sess.get(`${map}|${id}`) || { n: 0, z: 0, at: 0 };
	let L = [...ids];
	const key = { n: (a, b) => c(b).n - c(a).n, rec: (a, b) => c(b).at - c(a).at, z: (a, b) => c(b).z - c(a).z, nome: (a, b) => itemName(a).localeCompare(itemName(b)) }[prefs.ord] || ((a, b) => c(b).n - c(a).n);
	L.sort(key);
	if (prefs.ord !== 'nome') L.sort((a, b) => (c(b).n > 0) - (c(a).n > 0));
	if (!prefs.zero) L = L.filter(id => c(id).n > 0);
	return L.map(id => ({ id, ...c(id) }));
}
function barHtml() {
	return `<div class="lf-bar"><span class="t" title="Filtro de Loot · arraste por qualquer parte"><b>Filtro de Loot</b><span class="m"></span></span>
		<button class="lf-sw" data-a="pw" title="Ligar ou desligar o filtro inteiro"></button>
		<button class="lf-ib" data-a="win" title="Abrir o Filtro de Loot">⚙</button>
		<button class="lf-ib" data-a="close" title="Esconder o widget (volta pela janela, por Esc → Itens ou pelo atalho)">✕</button></div>`;
}
function rebuild(force) {
	const b = box();
	if (!widget.__active || !b) return;
	b.hidden = !visible();
	if (b.hidden) return;
	if (ladoFixo()) prefs.baixo = ladoFixo() === 'baixo';
	const sig = `${prefs.c}x${prefs.r}`;
	const hr = widget._host.getBoundingClientRect(), edge0 = anchorLeft ? hr.left : hr.right, foot0 = prefs.baixo ? hr.bottom : NaN;
	if (force || sig !== built || !b.firstChild) {
		built = sig;
		b.innerHTML = `${barHtml()}<div class="lf-g"></div><div class="lf-ft"><span class="n"></span><span class="off">Desligado: pegando tudo</span><span class="z"></span></div>
			<span class="rz rzl" data-rz="l" title="Redimensionar: colunas (anda de slot em slot)"></span><span class="rz rzr" data-rz="r" title="Redimensionar: colunas (anda de slot em slot)"></span><span class="rz rzv" data-rz="v" title="Redimensionar: linhas (anda de slot em slot)"></span><span class="rz rzc rzlv" data-rz="lv" title="Redimensionar: colunas e linhas"></span><span class="rz rzc rzrv" data-rz="rv" title="Redimensionar: colunas e linhas"></span>`;
		byId = new Map(); spare = []; moreEl = null;
		if (drag) b.querySelector(`[data-rz="${drag.side}"]`)?.classList.add('act');
	}
	b.classList.toggle('baixo', !!prefs.baixo);
	b.classList.toggle('autohide', !!prefs.hide);
	b.classList.toggle('glass', !!prefs.glass);
	b.style.setProperty('--c', prefs.c);
	fill();
	keepEdge(edge0);
	if (Number.isFinite(foot0)) {   // barra embaixo: o widget cresce para cima, o pé fica parado
		const d = widget._host.getBoundingClientRect().bottom - foot0;
		if (Math.abs(d) >= 1) widget._host.style.top = `${widget._host.offsetTop - d}px`;
	}
	if (!arrasto) cabecalhoNaTela();
}
function slotNote(id) {
	const map = curMap(), e = sess.get(`${map}|${id}`), st = stateOf(id, map), p = info.get(id);
	modsOf(id);   // o clique direito já encontra o estado dos outros módulos
	return [st === 'never' ? `Nunca (todo mapa${S.hard.has(Number(id)) ? ', mesmo com afixo' : ''})` : st === 'here' ? 'Não pegar neste mapa' : 'Pegando', p ? (p.npc ? `vende por ${fmt(p.npc)} z` : 'sem preço: descartado') : '',
		e?.n ? `nesta sessão: ${fmt(e.n)} evitado${e.n > 1 ? 's' : ''}${e.z ? `, +${fmt(e.z)} z` : ''}` : 'nada filtrado ainda nesta sessão', 'clique direito: voltar a pegar, outros módulos'].filter(Boolean).join(' · ');
}
function slotMenu(id) {
	if (!id) return null;
	return [{ title: itemName(id) }, ...menu(id, curMap(), false), { label: 'Informações do item', icon: 'ℹ', action: () => ItemSlot.showInfo({ ITID: id, IsIdentified: 1 }) }];
}
function fill(changed) {
	const b = box();
	if (!b || b.hidden) return;
	const grid = b.querySelector('.lf-g'), L = list(), cap = prefs.c * prefs.r;
	const over = prefs.more && L.length > cap;
	const mk = () => { const e = document.createElement('span'); e.className = 'islot ls'; return e; };
	const want = [], seen = new Set();
	wantInfo(L.map(x => x.id));
	let free = 0;
	for (let i = 0; i < cap; i++) {
		let s, key, cls = 'islot ls';
		const it = over && i === cap - 1 ? null : L[i];
		if (over && i === cap - 1) {
			s = moreEl ||= mk();
			key = 'more' + (L.length - cap + 1); cls += ' more';
		} else if (it) {
			s = byId.get(it.id);
			if (!s) { s = mk(); byId.set(it.id, s); }
			seen.add(it.id);
			const p = info.get(it.id);
			cls += (it.n ? '' : ' zero') + (p && !p.npc ? ' disc' : '');
			key = `${it.id}:${it.n}:${cls}`;
		} else {
			s = spare[free] || (spare[free] = mk());
			free++;
			key = 'empty'; cls += ' empty';
		}
		want.push(s);
		if (s._k === key) continue;
		s._k = key; s.className = cls;
		if (!it) {
			s._id = 0; s.dataset.id = '';
			s.replaceChildren();
			if (cls.includes('more')) { s.textContent = `+${L.length - cap + 1}`; s.title = `Mais ${L.length - cap + 1}: abre o Filtro de Loot só com os filtrados deste mapa`; }
			delete s.__isItem; s.__isOpts = { info: false };
			continue;
		}
		if (s._id !== it.id) {
			s.replaceChildren(); s._id = it.id; s.dataset.id = it.id;
			ItemSlot.fill(s, { ITID: it.id, IsIdentified: 1 }, { count: 0, badges: false, note: () => slotNote(+s.dataset.id), menu: () => slotMenu(+s.dataset.id) });
			const d = document.createElement('i'); d.className = 'dst'; s.append(d);
		}
		let q = s.querySelector(':scope > b.lq');
		if (!q) { q = document.createElement('b'); q.className = 'lq'; s.append(q); }
		const txt = it.n ? fmtN(it.n) : '';
		if (q.textContent !== txt) q.textContent = txt;
		if (changed?.has?.(it.id) && prefs.flash) s.classList.add(s._h = s._h === 'hit' ? 'hit2' : 'hit');
	}
	for (const [id, el] of byId) if (!seen.has(id)) { el.remove(); byId.delete(id); }
	for (const el of spare.splice(free)) el.remove();
	if (!over && moreEl) { moreEl.remove(); moreEl = null; }
	const kids = grid.children;
	for (let i = 0; i < want.length; i++) if (kids[i] !== want[i]) grid.insertBefore(want[i], kids[i] || null);
	while (kids.length > want.length) kids[kids.length - 1].remove();
	// barra e rodapé
	const map = curMap(), drops = dropsOf(map, false), tot = [...sess.values()].filter(e => e.map === map).reduce((a, e) => [a[0] + e.n, a[1] + e.z], [0, 0]);
	b.classList.toggle('off', !S.on);
	b.querySelector('.lf-sw')?.classList.toggle('on', S.on);
	const m = b.querySelector('.lf-bar .m'), name = `· ${mapLabel(map)}`;
	if (m && m.textContent !== name) m.textContent = name;
	const n = b.querySelector('.lf-ft .n'), nt = drops ? `${L.length} de ${drops.length} · evitados ${fmt(tot[0])}` : 'lendo os drops… ↻';
	if (n.textContent !== nt) n.textContent = nt;
	n.classList.toggle('reload', !drops);
	n.title = drops ? '' : 'Clique para ler os drops deste mapa de novo';
	const z = b.querySelector('.lf-ft .z'), zt = `+${fmt(tot[1])} z`;
	if (z.textContent !== zt) z.textContent = zt;
}

// ---------------------------------------------------------------- posição: barra para o lado da borda mais perto (como o Grupo)
function ladoPelaPosicao() {
	const h = widget._host, b = box();
	if (!h || !b || b.hidden || ladoFixo()) return;
	const r = h.getBoundingClientRect(), mid = r.top + r.height / 2;
	const baixo = prefs.baixo ? mid >= innerHeight / 2 - 24 : mid > innerHeight / 2 + 24;
	if (baixo !== !!prefs.baixo) { prefs.baixo = baixo; b.classList.toggle('baixo', baixo); save(); }
}
/** A barra flutua fora do painel: encostado na borda da tela, ela iria para fora; aí vai para o outro lado. */
function cabecalhoNaTela() {
	const b = box(), hd = b?.querySelector('.lf-bar');
	if (!b || !hd || b.hidden) return;
	const r = hd.getBoundingClientRect();
	if (!r.height) return;
	const baixo = b.classList.contains('baixo'), vira = baixo ? r.bottom > innerHeight : r.top < 0;
	if (!vira) return;
	b.classList.toggle('baixo', !baixo);
	if (!ladoFixo()) { prefs.baixo = !baixo; save(); }
}
/**
 * Arrastando: passou da metade da tela, a barra troca de lado na hora. Pela barra, ela fica parada embaixo do cursor e o painel
 * é que vai para o outro lado (pedido do usuário: "o mouse salta junto da barra"); pelo painel, quem fica embaixo do cursor é o painel.
 */
let arrasto = null, engolir = false;
function startDragWatch(byBar) {
	if (arrasto) return;
	arrasto = { seen: false, shift: 0, byBar };
	requestAnimationFrame(dragWatch);
}
function dragWatch() {
	if (!arrasto) return;
	if (!widget._cancelDrag) { if (arrasto.seen) { endDragWatch(); return; } requestAnimationFrame(dragWatch); return; }
	arrasto.seen = true;
	const b = box(), hd = b?.querySelector('.lf-bar');
	if (b && hd && !ladoFixo()) {
		const ref = arrasto.byBar ? hd.getBoundingClientRect() : widget._host.getBoundingClientRect(), mid = ref.top + ref.height / 2;
		const baixo = prefs.baixo ? mid >= innerHeight / 2 - 24 : mid > innerHeight / 2 + 24;
		if (baixo !== !!prefs.baixo) {
			const r0 = hd.getBoundingClientRect();
			prefs.baixo = baixo;
			b.classList.toggle('baixo', baixo);
			if (arrasto.byBar) {
				const d = (r0.top - hd.getBoundingClientRect().top) / uiScale();
				arrasto.shift += d;
				b.style.transform = arrasto.shift ? `translateY(${arrasto.shift}px)` : '';
			}
		}
	}
	requestAnimationFrame(dragWatch);
}
function endDragWatch() {
	if (!arrasto) return;
	const b = box(), shift = arrasto.shift;
	arrasto = null;
	if (b) b.style.transform = '';
	if (shift) widget._host.style.top = `${widget._host.offsetTop + shift * uiScale()}px`;   // o translate é na medida do widget
	cabecalhoNaTela();
	save();
}

// ---------------------------------------------------------------- redimensionar em saltos de slot (como o Contador de Loot)
let drag = null, anchorLeft = false;
function keepEdge(edge0) {
	const host = widget._host, rc = host.getBoundingClientRect(), d = (anchorLeft ? rc.left : rc.right) - edge0;
	if (!Number.isFinite(edge0) || Math.abs(d) < 1) return;
	host.style.left = `${host.offsetLeft - d}px`;
}
function onDown(e) {
	if (e.button !== 0) return;
	const rz = e.target.closest?.('.rz');
	if (!rz) return;
	drag = { side: rz.dataset.rz, x: e.clientX, y: e.clientY, c: prefs.c, r: prefs.r };
	anchorLeft = drag.side[0] === 'r';
	rz.classList.add('act');
	box().insertAdjacentHTML('beforeend', `<span class="dim">${prefs.c} × ${prefs.r}</span>`);
	e.preventDefault(); e.stopPropagation();
}
function onMove(e) {
	if (!drag) return;
	const k = uiScale(), dx = (e.clientX - drag.x) / k, dy = (e.clientY - drag.y) / k, sd = drag.side;
	const h = sd[0] === 'l' ? -dx : sd[0] === 'r' ? dx : 0;
	const c = sd === 'v' ? drag.c : clamp(drag.c + Math.round(h / CELL), LIM.c[0], LIM.c[1]);
	const r = sd.includes('v') ? clamp(drag.r + Math.round((prefs.baixo ? -dy : dy) / CELL), LIM.r[0], LIM.r[1]) : drag.r;
	if (c !== prefs.c || r !== prefs.r) {
		prefs.c = c; prefs.r = r;
		const d = box().querySelector('.dim');
		rebuild(true);
		if (d && !d.isConnected) box().append(d);
	}
	const d = box().querySelector('.dim');
	if (d) d.textContent = `${prefs.c} × ${prefs.r} · ${prefs.c * prefs.r} slots`;
}
function onUp() {
	if (!drag) return;
	box()?.querySelector('.dim')?.remove();
	box()?.querySelectorAll('.rz.act').forEach(x => x.classList.remove('act'));
	drag = null; anchorLeft = false;
	save();
	WindowPlace.dragStop(widget, true, ...WindowPlace.screen());
}

// ---------------------------------------------------------------- ações
export function toggleOpen(on = !visible()) {
	prefs.open = on; save();
	rebuild(true);
	syncSub();
	emit('widget');
	if (on) queueMicrotask(() => widget._fixPositionOverflow?.());
}
export async function toggleOn() {
	try { await setOn(!S.on); notice(S.on ? 'Filtro de Loot ligado.' : 'Filtro de Loot desligado: pegando tudo.'); } catch (e) { notice(String(e?.message || e), true); }
}
function onClick(e) {
	if (engolir) { engolir = false; e.preventDefault(); e.stopImmediatePropagation(); return; }
	const a = e.target.closest?.('[data-a]')?.dataset.a;
	if (a === 'pw') toggleOn();
	else if (a === 'win') openWindow();
	else if (a === 'close') toggleOpen(false);
	else if (e.target.closest?.('.lf-ft .n.reload')) { WorldData.refreshMap(curMap()); }
	else if (e.target.closest?.('.ls.more')) openWindow('map', { map: curMap(), only: true });
}

// ---------------------------------------------------------------- servidor: sessão e eventos
async function syncSub() {
	if (!ask || Date.now() < readyAt) return;
	const want = visible() || globalThis.__lootFiltroWindow?.__active ? 1 : 0;
	if (subbed === want) return;
	subbed = want;
	try {
		await req(`sub ${want}`);
		if (want) await loadSess();
	} catch { subbed = null; }
}
export async function loadSess() {
	const d = await req('sess');
	sess.clear();
	const now = Date.now();
	for (const [map, id, n, z, ago] of d.d || []) sess.set(`${map}|${id}`, { map, id: Number(id), n: Number(n), z: Number(z), at: now - Number(ago) * 1000 });
	passList = (d.p || []).map(([id, map, why, opt, val, ago]) => ({ id: Number(id), map, why, opt: Number(opt), val: Number(val), at: now - Number(ago) * 1000 }));
	fill(); emit('sess');
}
export let passList = [];
widget.serverEvent = function (text) {
	let d;
	try { d = JSON.parse(text); } catch { return; }
	const changed = new Set(), now = Date.now();
	for (const [map, id, n, z] of d.d || []) {
		sess.set(`${map}|${id}`, { map, id: Number(id), n: Number(n), z: Number(z), at: now });
		if (map === curMap()) changed.add(Number(id));
	}
	for (const [id, map, why, opt, val] of d.p || []) passList.unshift({ id: Number(id), map, why, opt: Number(opt), val: Number(val), at: now });
	if (passList.length > 50) passList.length = 50;
	fill(changed);
	emit('sess');
};

/** Aviso ao entrar num mapa com filtro: com o widget visível ele só pisca; escondido, uma linha na Central de notificações. */
const seen = new Set();
let avisoToken = 0;
function avisoMapa() {
	const map = curMap(), token = ++avisoToken;
	if (!map || !S.on || prefs.aviso === 'nunca' || (prefs.aviso === 'sessao' && seen.has(map))) return;
	const run = () => {
		if (token !== avisoToken || map !== curMap()) return true;
		const ids = filteredOn(map), drops = dropsOf(map, false);
		if (!ids || !drops) return false;
		seen.add(map);
		if (!ids.length) return true;
		const b = box();
		if (visible() && b && !b.hidden && prefs.avisoWidget) {
			b.classList.add('acesa'); b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash');
			b.querySelectorAll('.ls[data-id]').forEach(s => s.classList.add(s._h = s._h === 'hit' ? 'hit2' : 'hit'));
			setTimeout(() => b.classList.remove('acesa'), 2500);
		} else {
			NotifyCenter.aviso({ icon: '⛔', title: mapLabel(map), text: `${ids.length} de ${drops.length} drops filtrados`, click: () => openWindow('map', { map, only: true }) });
		}
		return true;
	};
	if (run()) return;
	const off = WorldData.onChange((what, key) => { if (what === 'map' && key === map && run()) off(); });
	setTimeout(off, 15000);
}

widget.init = function () {
	const root = this.getRoot();
	root.addEventListener('pointerdown', onDown, true);
	root.addEventListener('click', onClick, true);
	// toque e caneta: não há hover; a barra acende por 4 s
	let toque = 0;
	root.addEventListener('pointerdown', e => {
		if (e.pointerType === 'mouse') return;
		box()?.classList.add('acesa');
		clearTimeout(toque);
		toque = setTimeout(() => box()?.classList.remove('acesa'), 4000);
	});
	addEventListener('pointermove', onMove);
	addEventListener('pointerup', onUp);
	this.draggable('#LootFiltro');
	this.dragThreshold = 6;
	this.placeSize = {   // #1362: colunas e linhas de cada tela
		get: () => ({ c: prefs.c, r: prefs.r }),
		set: s => {
			prefs.c = clamp(Number(s.c) || prefs.c, ...LIM.c); prefs.r = clamp(Number(s.r) || prefs.r, ...LIM.r);
			const baixo = prefs.baixo;
			rebuild(true);
			// ainda fora do lugar (o WindowPlace põe em seguida): o lado da barra não pode mudar por causa desta posição
			if (prefs.baixo !== baixo) { prefs.baixo = baixo; box()?.classList.toggle('baixo', !!baixo); }
			save();
		},
	};
	this.canStartDrag = ev => {
		if (drag) return false;
		const el = ev.composedPath?.()[0];
		if (el?.closest?.('button, .rz, .ls.more')) return false;   // botões, bordas e "+N" têm ação própria: não arrastam
		startDragWatch(!!el?.closest?.('.lf-bar'));
		return true;
	};
	this.onDragStop = (ev, { moved } = {}) => {
		endDragWatch();
		if (!moved) return;
		engolir = true;
		setTimeout(() => { engolir = false; }, 400);
	};
	this._fixPositionOverflow = function () {
		if (!this._host || !this._isDraggable) return;
		const S0 = WindowPlace.state, host = this._host;
		const known = S0?.geral?.LootFiltro || Object.values(S0?.telas || {}).some(t => t.janelas?.LootFiltro);
		if (!known) {   // 1ª vez: à direita, um pouco abaixo do meio de cima
			const w0 = host.getBoundingClientRect().width;
			if (w0) host.style.left = `${Math.max(0, innerWidth - 230 - w0)}px`;
			host.style.top = `${Math.round(innerHeight * 0.32)}px`;
		}
		WindowPlace.place(this, innerWidth, innerHeight);
		cabecalhoNaTela();
	};
	WorldData.onChange((what, key) => { if (what === 'map' && key === curMap()) fill(); });
	onChange(what => { if (what === 'info' || what === 'rules') fill(); });
};
widget.onAppend = function () {
	this._host.style.zIndex = '49';   // atrás de qualquer janela (elas começam em 50)
	readyAt = 0;                      // #1191: sem espera; a ponte segura o pedido feito no meio da troca de mapa
	subbed = null; built = '';
	rebuild(true);
	requestAnimationFrame(() => { ladoPelaPosicao(); cabecalhoNaTela(); });
	setTimeout(async () => {
		if (!this.__active || !ask) return;
		if (!S.loaded || loadedGid !== Session.GID) await loadRules().catch(() => {});
		await syncSub();
		dropsOf(curMap());   // pede os drops do mapa novo
		fill();
		avisoMapa();
	}, 0);
	const w = globalThis.__lootFiltroWindow;
	if (w?.keepOpen && !w.__active) w.append();
};
widget.onRemove = () => { drag = null; anchorLeft = false; endDragWatch(); };
/** Troca de personagem do grupo (#801): a sessão é do personagem; as regras são da conta (as mesmas). */
widget.onTrocaPersonagem = function () {
	sess.clear(); passList = []; readyAt = 0; subbed = null;
	if (this.__active) rebuild(true);
	syncSub();
};
widget.setTransport = fn => { ask = fn; };
widget.toggleOpen = () => toggleOpen();

// ---------------------------------------------------------------- Esc → Itens, atalhos e acesso de outras janelas
(globalThis.__escTiles ||= []).push(() => ({
	id: 'lootfiltro', c: 'item', l: 'Filtro de Loot', i: 'shield', kw: 'loot filtro autoloot drop pegar nao pegar lixo vender descartar mapa',
	note: S.loaded ? (S.on ? 'Ligado' : 'Desligado') : '', run: () => openWindow(),
}));
export const hkOn = Hotkeys.register({ id: 'lootfiltro.onoff', label: 'Ligar ou desligar o Filtro de Loot', module: 'Filtro de Loot', group: 'itens', run: () => toggleOn() });
export const hkWin = Hotkeys.register({ id: 'lootfiltro.window', label: 'Abrir o Filtro de Loot', module: 'Filtro de Loot', group: 'itens', run: () => globalThis.__lootFiltroWindow?.toggle?.() });
export const hkWidget = Hotkeys.register({ id: 'lootfiltro.widget', label: 'Mostrar ou esconder o widget do Filtro de Loot', module: 'Filtro de Loot', group: 'itens', run: () => toggleOpen() });

export function setSub() { subbed = null; syncSub(); }
export const relayout = () => { built = ''; rebuild(true); };
globalThis.__lootFiltro = { menu, stateOf, openWindow, isCard };
export default UIManager.addComponent(widget);
