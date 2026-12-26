/**
 * UI/Components/ItemEditor/ItemEditLive.js — camada ao vivo do editor de itens no jogo (épico 61, #929).
 * Plano: ro-source/docs/editor-itens/PLANO.md. Servidor: módulo Midgard `itemedit` (@itemedui, itemedit.hpp).
 *
 * Vale para TODO jogador, não só o GM: as correções de nome, descrição, recurso (ícone, arte e sprite no chão), ClassNum e
 * View chegam do servidor e trocam o ItemTable do client (o objeto vivo que o DB.getItemInfo devolve) e a camada por cima do
 * ItemMeta. Nada é gravado no PC: a cada abertura do client a lista inteira vem de novo (`since 0`), e depois só o que mudou
 * (`@@event itemedit <id> <versão>` → `since <última versão>`).
 *
 * Campo ausente = original do jogo: o original de cada item tocado fica guardado aqui (`original(id)`), e volta quando a
 * correção sai. Textos chegam em encodeURIComponent.
 *
 *   import ItemEditLive from 'UI/Components/ItemEditor/ItemEditLive.js';   // ou globalThis.__itemEditLive
 *   ItemEditLive.sync()            // pede o que mudou (o MapEngine chama a cada mapa; só a 1ª vez vai ao servidor)
 *   ItemEditLive.edited(id)        // campos corrigidos do item: { n, d, i, a, c, w } (texto já decodificado) ou null
 *   ItemEditLive.original(id)      // { name, desc, res, classNum, view } como o jogo trazia
 *   ItemEditLive.isGM()            // o servidor disse que este personagem é GM 99
 *   ItemEditLive.stateOf(id)       // item criado no editor (#940): 0 rascunho (só o GM vê), 1 ativo, 2 desativado; null = item do jogo
 *   ItemEditLive.draftEntry(id, { n, i, k })   // o client passa a conhecer um rascunho (lista da janela)
 *   ItemEditLive.forget(id)        // rascunho descartado ou item excluído
 *   ItemEditLive.ownView(view)     // desenho próprio (#941): { k: 'h' chapéu | 'r' capa | 'a' arma | 'e' escudo (#1044), f: arquivo, c: camada na Capa 'a' | 'f' | 't' } ou null
 *   ItemEditLive.spriteName(capa?, view)   // nome do desenho do View naquela posição
 *   ItemEditLive.wearsView(id)     // chapéu ou capa: o desenho é o View
 *   ItemEditLive.followsView(id)   // o ClassNum acompanha o View (item criado ou com View corrigido, sem ClassNum próprio)
 *   ItemEditLive.dropIds()         // itens com drop editado (#942; só o GM recebe a lista); onDrops(fn) avisa os que entraram ou saíram dela
 *   evento de janela 'ro-drops' ({ detail: { id, ids } })   // os drops destes itens mudaram (ids null = de qualquer um): quem guarda cópia (WorldData, Atlas, Caçadas, Álbum) refaz
 *   ItemEditLive.onChange(fn)      // fn(ids) depois de aplicar uma mudança (a janela do editor relê a ficha)
 */
import DB from 'DB/DBManager.js';
import ItemTable from 'DB/Items/ItemTable.js';
import OwnGear from 'DB/Items/OwnGear.js';
import HatTable from 'DB/Items/HatTable.js';
import RobeTable from 'DB/Items/RobeTable.js';
import RobeLayer from 'DB/Items/RobeLayer.js';
import EntityManager from 'Renderer/EntityManager.js';
import Camadas from 'Renderer/Entity/Camadas.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import Storage from 'UI/Components/Storage/Storage.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import { forget as forgetVisual, lookOf, setOwn } from 'UI/Components/ItemVisual/ItemVisual.js';

const CMD = 'itemedui';
let ask = null;
let version = -1;          // -1 = nunca sincronizou nesta abertura do client
let busy = null;
let gm = false;           // o servidor diz se este personagem é GM 99 (o editor e o menu só aparecem para ele)
let again = false;
const edits = new Map();   // id -> { n, d, i, a, c, w } (decodificados)
const originals = new Map();
const listeners = new Set();
const made = new Map();    // itens criados no editor (#940): id -> 0 rascunho, 1 ativo, 2 desativado
export const DISABLED = ' [DISABLED]';
let drops = new Set();     // itens com drop editado (#942), só para o GM
const dropListeners = new Set();
export const dropIds = () => drops;
export const onDrops = fn => { dropListeners.add(fn); };

// ---------------------------------------------------------------- desenho próprio (#941, DEC-38)
// O servidor manda a lista View → arquivo (`vw` no since e na ficha); aqui ela entra na HatTable/RobeTable, como os desenhos do jogo.
// A última lista fica no localStorage: na seleção de personagem e nos primeiros segundos do mapa o since ainda não chegou, e sem ela o
// chapéu apareceria só depois. O since 0 do login sempre manda a lista inteira e corrige.
const VIEWS_KEY = 'ItemEditor.desenhos';
const HAT_PARTS = ['accessory', 'accessory2', 'accessory3'];
const views = new Map();   // view -> { k: 'h' chapéu | 'r' capa | 'a' arma | 'e' escudo, f: arquivo, c: camada }
const isGear = k => k === 'a' || k === 'e';   // desenhados pelo item, não pelo View: moram no OwnGear (#1044)
OwnGear.bind(id => ItemMeta.view(id));
function setView(view, k, f, c) {
	const was = views.get(view);
	if (was && was.k === k && was.f === f && was.c === c) return false;
	if (was && was.k !== k) dropView(view);
	views.set(view, { k, f, c });
	if (isGear(k)) { OwnGear.setView(view, k, f); return true; }
	RobeLayer.setLayer(view, c);   // o desenho lê a camada a cada quadro: quem está na tela muda na hora
	if (k === 'r') RobeTable[view] = f;
	else HatTable[view] = `_${f}`;
	setOwn(k, view, true);
	return true;
}
function dropView(view) {
	const was = views.get(view);
	if (!was) return false;
	views.delete(view);
	if (isGear(was.k)) { OwnGear.dropView(view); return true; }
	RobeLayer.setLayer(view, 'a');
	delete (was.k === 'r' ? RobeTable : HatTable)[view];
	setOwn(was.k, view, false);
	return true;
}
/** Quem está na tela com um desenho que mudou pede os arquivos de novo (o View é o mesmo, o servidor não avisa). */
function redress(changed) {
	if (!changed.size) return;
	Camadas.redraw(changed);   // camadas do Armário (#1329)
	EntityManager.forEach(e => {
		for (const part of [...HAT_PARTS, 'robe']) {
			const view = e[part];
			if (changed.has(view) && (part === 'robe' || views.get(view)?.k !== 'r')) e[part] = view;   // desenho de chapéu também veste a Capa
		}
		// arma guarda o View; escudo, o número do item
		if (changed.has(e.weapon)) e.weapon = e.weapon;
		if (e.shield > 0 && changed.has(OwnGear.viewFor(e.shield, 'e') || OwnGear.viewFor(e.shield, 'a'))) e.shield = e.shield;
	});
}
const camOf = c => (c === 'f' || c === 't' ? c : 'a');
/** O tipo da arma e o que desenhar numa classe sem o arquivo, para o View próprio que o item usa (#1044). */
function baseGear(id) {
	const view = ItemMeta.view(id), k = OwnGear.get(view)?.k;
	if (!k) return;
	const classNum = Number(DB.getItemInfo(id)?.ClassNum) || 0;
	OwnGear.setBase(view, k === 'e' ? { alt: id } : { type: Math.max(0, ItemMeta.RA_WEAPON.indexOf(ItemMeta.get(id)?.subtype || '')), alt: classNum });
}
/** A arma ou o escudo destes itens passou a ter (ou deixou de ter) desenho próprio: quem está na tela com eles desenha de novo.
 *  `was`: item → o que o jogo punha em `entity.weapon` antes. O servidor também reenvia a aparência, mas pode chegar antes da correção. */
function rearm(was) {
	if (!was.size) return;
	EntityManager.forEach(e => {
		if (was.has(e._weaponItem) && e.weapon === was.get(e._weaponItem)) e.weapon = DB.getWeaponViewID(e._weaponItem);
		if (was.has(e.shield)) e.shield = e.shield;
	});
}
/** [[view, 'h' | 'r' | 'a' | 'e', arquivo, camada], ...]; `all`: a lista é a inteira (o que não veio deixou de existir). */
function applyViews(list, all = false) {
	const changed = new Set(), seen = new Set();
	for (const [view, k, f, c] of list || []) {
		seen.add(Number(view));
		if (setView(Number(view), 'rae'.includes(k) ? k : 'h', String(f), camOf(c))) changed.add(Number(view));
	}
	if (all) for (const view of [...views.keys()]) if (!seen.has(view) && dropView(view)) changed.add(view);
	if (!changed.size) return;
	try { localStorage.setItem(VIEWS_KEY, JSON.stringify([...views].map(([v, { k, f, c }]) => [v, k, f, c]))); } catch { /* cheio: só perde o adiantamento */ }
	redress(changed);
}
try {
	for (const [view, k, f, c] of JSON.parse(localStorage.getItem(VIEWS_KEY) || '[]')) if (/^ro_\d+_[0-9a-f]{8}$/.test(f)) setView(Number(view), k, f, camOf(c));
} catch { /* sem a lista guardada, espera o since */ }
export const ownView = view => views.get(Number(view)) || null;
/** Nome do desenho de um View na posição: capa usa a RobeTable, menos o desenho próprio de chapéu. */
export const spriteName = (robe, view) => (isGear(ownView(view)?.k) ? '' : (robe && ownView(view)?.k !== 'h' ? RobeTable : HatTable)[view] || '');

const unpack = text => {
	try {
		return decodeURIComponent(String(text));
	} catch {
		return String(text);
	}
};
export const pack = text => encodeURIComponent(String(text)).replace(/[!'()*~]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());

export function setTransport(fn) {
	ask = fn;
}
export function onChange(fn) {
	listeners.add(fn);
	return () => listeners.delete(fn);
}

/** Pedido ao servidor: devolve o corpo depois de "ok|" ou lança o erro. */
export async function call(line, timeout = 10000) {
	if (!ask) throw new Error('Servidor indisponível.');
	const text = String(await ask(CMD, line, timeout));
	const bar = text.indexOf('|');
	const head = bar < 0 ? text : text.slice(0, bar);
	const body = bar < 0 ? '' : text.slice(bar + 1);
	if (head !== 'ok') throw new Error(body || 'Resposta inesperada do servidor.');
	return body;
}

/** Como o jogo trazia o item (guardado antes da primeira correção). */
export function original(id) {
	id = Number(id);
	if (made.has(id)) return { name: '', desc: '', res: '', illust: '', classNum: undefined, view: 0, known: true };
	if (originals.has(id)) return originals.get(id);
	const it = DB.getItemInfo(id);
	return {
		name: it.identifiedDisplayName || '',
		desc: it.identifiedDescriptionName || '',
		res: it.identifiedResourceName || '',
		illust: it.illustResourcesName || '',
		classNum: it.ClassNum,
		view: ItemMeta.baseView(id),
		known: it !== DB.getItemInfo(-1)
	};
}
export function edited(id) {
	return edits.get(Number(id)) || null;
}
export function editedIds() {
	return [...edits.keys()].filter(id => !made.has(id));
}
/** Chapéu ou capa: o desenho no personagem é o View (arma e escudo saem do tipo). */
export const wearsView = id => /^(accessory|robe)/.test(lookOf(Number(id))?.part || '');
/** ClassNum (cópia do View no client): sem correção própria, acompanha o View que o editor mudou. */
export function followsView(id) {
	id = Number(id);
	const f = edits.get(id);
	return !!f && !('c' in f) && (made.has(id) || 'w' in f) && wearsView(id);
}
function followView(id, it) {
	if (followsView(id) && ItemMeta.view(id)) it.ClassNum = ItemMeta.view(id);
}
export const stateOf = id => (made.has(Number(id)) ? made.get(Number(id)) : null);

/** Item criado no editor (#940): o client não tem a entrada dele; cria no ItemTable e no ItemMeta. `z` = estado, `k` = Dados completos. */
function applyMade(id, raw) {
	const st = Number(raw.z);
	if (st === 3) { forget(id); return; }
	const f = {};
	for (const [k, v] of Object.entries(raw)) if (k !== 'z' && k !== 'k') f[k] = k === 'c' || k === 'w' ? Number(v) : unpack(v);
	const data = dataOf(raw.k);
	made.set(id, st);
	edits.set(id, f);
	const name = (f.n || `#${id}`) + (st === 2 ? DISABLED : ''), desc = f.d || '', res = f.i || '';
	const it = ItemTable[id] || (ItemTable[id] = {});
	Object.assign(it, { identifiedDisplayName: name, identifiedDescriptionName: desc, identifiedResourceName: res,
		unidentifiedDisplayName: name, unidentifiedDescriptionName: desc, unidentifiedResourceName: res, slotCount: data.sl || 0 });
	if ('c' in f) it.ClassNum = f.c;
	else delete it.ClassNum;
	if (f.a) it.illustResourcesName = f.a;
	else delete it.illustResourcesName;
	ItemMeta.setLiveId(id, true);
	ItemMeta.setLiveView(id, 'w' in f ? f.w : null);
	ItemMeta.setLiveData(id, data);
	followView(id, it);
	baseGear(id);
	forgetVisual(id);
}
export function draftEntry(id, fields) {
	applyMade(Number(id), { ...fields, z: 0 });
}
export function forget(id) {
	id = Number(id);
	if (!made.has(id)) return;
	made.delete(id);
	edits.delete(id);
	delete ItemTable[id];
	ItemMeta.setLiveId(id, false);
	ItemMeta.setLiveView(id, null);
	ItemMeta.setLiveData(id, null);
	forgetVisual(id);
}

/** Campo `x` do servidor ("t.5_l.256_j0.-1", #936) → { t: 5, l: 256, j0: -1 }. */
export function dataOf(x) {
	const o = {};
	for (const tok of String(x || '').split('_')) {
		const i = tok.indexOf('.');
		if (i > 0 && /^-?\d+$/.test(tok.slice(i + 1))) o[tok.slice(0, i)] = Number(tok.slice(i + 1));
	}
	return o;
}
/** { t: 5, l: 256 } → "t.5_l.256" (vazio = nada mudou). */
export const dataText = o => Object.entries(o).map(([k, v]) => `${k}.${Math.trunc(Number(v))}`).join('_');

/** Põe a correção (ou o original) no ItemTable e no ItemMeta. */
function applyOne(id, raw) {
	if (raw && 'z' in raw) { applyMade(id, raw); return; }
	const fields = {};
	for (const [k, v] of Object.entries(raw || {})) fields[k] = k === 'c' || k === 'w' ? Number(v) : unpack(v);
	const has = Object.keys(fields).length > 0;
	if (has && !originals.has(id)) originals.set(id, original(id));
	const base = originals.get(id);
	if (!base) return;   // nunca tocado e sem correção: nada a fazer
	const it = DB.getItemInfo(id);
	if (!base.known && has && !it.identifiedDisplayName) return;   // item que o client não conhece (fase 4 cria)
	it.identifiedDisplayName = 'n' in fields ? fields.n : base.name;
	it.identifiedDescriptionName = 'd' in fields ? fields.d : base.desc;
	it.identifiedResourceName = 'i' in fields ? fields.i : base.res;
	// ilustração da carta (#992): o campo `a` do servidor
	if ('a' in fields) it.illustResourcesName = fields.a;
	else if (base.illust) it.illustResourcesName = base.illust;
	else delete it.illustResourcesName;
	if ('c' in fields) it.ClassNum = fields.c;
	else if (base.classNum === undefined) delete it.ClassNum;
	else it.ClassNum = base.classNum;
	ItemMeta.setLiveView(id, 'w' in fields ? fields.w : null);
	ItemMeta.setLiveData(id, 'x' in fields ? dataOf(fields.x) : null);   // aba Dados (#936): peso, preço, tipo, posição, quem equipa
	if (has) edits.set(id, fields);
	else edits.delete(id);
	followView(id, it);
	baseGear(id);
	forgetVisual(id);
}

/** Redesenha o que está na tela com o item: Mochila e Kafra (setItems de novo) e quem ouve o evento. */
function redraw(ids) {
	const set = new Set(ids.map(Number));
	for (const [name, ctl] of [['Mochila', Inventory], ['Kafra', Storage]]) {
		try {
			const comp = ctl?.getUI?.() || ctl;
			const list = typeof comp?.stList === 'function' ? comp.stList() : comp?.list;
			if (!Array.isArray(list) || typeof comp.setItems !== 'function') continue;
			const hit = list.filter(item => set.has(Number(item.ITID))).map(item => ({ ...item }));
			if (hit.length) comp.setItems(hit);
		} catch (error) {
			console.warn('[itemedit] redesenho', name, error);
		}
	}
	globalThis.__itemTooltip?.refresh?.();
	window.dispatchEvent(new CustomEvent('ro-itemedit', { detail: { ids: [...set] } }));
	for (const fn of listeners) {
		try {
			fn([...set]);
		} catch (error) {
			console.error('[itemedit]', error);
		}
	}
}

/** Aplica uma resposta do `since`. */
export function applySince(body) {
	const data = typeof body === 'string' ? JSON.parse(body) : body;
	const ids = [];
	if (data.vw) applyViews(data.vw, version < 0);
	const was = new Map((data.d || []).map(([id]) => [Number(id), DB.getWeaponViewID(Number(id))]));
	for (const [id, fields] of data.d || []) {
		applyOne(Number(id), fields);
		ids.push(Number(id));
	}
	rearm(was);
	version = Math.max(version, Number(data.v) || 0);
	if ('gm' in data) gm = Number(data.gm) === 1;
	if (data.dd) {
		const now = new Set(data.dd.map(Number)), diff = [...now].filter(id => !drops.has(id)).concat([...drops].filter(id => !now.has(id)));
		drops = now;
		if (diff.length) for (const fn of dropListeners) fn(diff);
	}
	if (ids.length) redraw(ids);
	return ids;
}

/** Pede ao servidor o que mudou desde a última versão conhecida. Sem `force`, só a primeira vez (login). */
export function sync(force = false) {
	if (!ask) return Promise.resolve([]);
	if (!force && version >= 0) return Promise.resolve([]);
	if (busy) {
		again = again || force;
		return busy;
	}
	busy = (async () => {
		try {
			return applySince(await call(`since ${Math.max(0, version)}`));
		} catch (error) {
			if (!/not in game|fora do jogo/i.test(String(error?.message))) console.warn('[itemedit] since:', error?.message || error);
			return [];
		} finally {
			busy = null;
			if (again) {
				again = false;
				sync(true);
			}
		}
	})();
	return busy;
}

/** `@@event itemedit <id> <versão> [drops [id,id,...]]`: outro GM (ou você) salvou; pede o que mudou. */
export function serverEvent(text) {
	const [id, ver, what, more] = String(text).trim().split(/\s+/).map((t, i) => (i < 2 ? Number(t) : t));
	const ids = more ? more.split(',').map(Number) : id ? [id] : null;   // null (Editor de monstros, muitos de uma vez): qualquer item
	if (what === 'drops') window.dispatchEvent(new CustomEvent('ro-drops', { detail: { id, ids } }));
	if (ver && ver <= version) return;
	sync(true);
}

/** Depois de um salvamento pela janela: a ficha já voltou; aplica sem esperar o evento. */
export function applyFicha(ficha, quiet = false) {
	if (ficha.vw) applyViews([[ficha.vw[0], ficha.vw[1], ficha.vw[2], ficha.vw[4]]]);   // [3] = quantos itens usam
	const was = new Map([[Number(ficha.id), DB.getWeaponViewID(Number(ficha.id))]]);
	applyOne(Number(ficha.id), ficha.novo ? { ...ficha.ed, z: ficha.novo.st, k: dataText(ficha.dt) } : ficha.ed || {});
	rearm(was);
	if (quiet) return;
	if (ficha.v > version && version >= 0) sync(true);
	redraw([ficha.id]);
}

// troca de personagem do grupo (#801): o GM pode ter mudado; pede de novo (as correções são do servidor, não mudam)
if (typeof window !== 'undefined') window.addEventListener('ro-personagem-pronto', () => sync(true));

/** O personagem logado é GM 99 (pela resposta do servidor; false até sincronizar). */
export const isGM = () => gm;

const ItemEditLive = { isGM, setTransport, onChange, dropIds, onDrops, call, sync, serverEvent, applySince, applyFicha, stateOf, draftEntry, forget, ownView, spriteName, wearsView, followsView, original, edited, editedIds, pack, unpack, dataOf, dataText };
globalThis.__itemEditLive = ItemEditLive;
export default ItemEditLive;
