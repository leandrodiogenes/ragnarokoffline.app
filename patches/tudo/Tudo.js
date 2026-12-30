/**
 * UI/Components/TudoWindow/Tudo.js — os dados da janela Tudo que eu tenho (épico 97, #1613): lugares, itens e onde cada um está.
 *
 *   Tudo.load()        // pergunta a versão de cada lugar e só pede de novo o que mudou; várias chamadas juntas viram uma
 *   Tudo.places        // Map 'k3' | 'm150001' | 'c150001' -> { key, kind, id, name, used, max, state, cls, lv, sex, rows }
 *   Tudo.entries       // [{ key, id, item, name, text, gear, lv, less, at: Map(lugar -> { n, rows }) }]   cópias iguais somam numa entrada
 *   Tudo.move(destino, linhas)   // 'm' | 'k3' | 'a' (a casa de cada um); linhas = [{ place, key, id, n }]. Resolve com o texto do resultado
 *   Tudo.onChange(fn)      // 'all' leu e algo mudou, 'bag' só a mochila, 'uso', 'pages'
 *   Tudo.rowOf(item)       // item da Mochila do jogo -> linha, do jeito que está agora
 *
 * Em dia sem pesar (#1632): o que muda na Mochila aparece na hora e, com o bot caçando, no máximo a cada BAG_MS; lote e Kafra aberta avisam; e, só com a
 * janela aberta, a cada BEAT_MS a versão de cada lugar é conferida. Nada mudou = nada é refeito nem redesenhado.
 *
 * A mochila do personagem que você joga não vem do servidor: sai da Mochila do jogo, que já está na tela e sempre em dia. Protocolo: midgard/tudo.hpp.
 */
import DB from 'DB/DBManager.js';
import Session from 'Engine/SessionStorage.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import Equipment from 'UI/Components/Equipment/Equipment.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import KafraLote from 'UI/Components/KafraLote/KafraLote.js';
import Storage from 'UI/Components/Storage/Storage.js';
import { Paginas } from 'UI/Components/Storage/StoragePages.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import Uso, { OFICIOS } from './TudoUso.js';

export const NAO_IDENT = 1, PRESO = 2, VESTIDO = 4, FAVORITO = 8;
const TYPE = { Healing: 0, Usable: 2, Etc: 3, Armor: 4, Weapon: 5, Card: 6, Petegg: 7, Petarmor: 8, Ammo: 10, Delayconsume: 11, Shadowgear: 12, Cash: 18 };
const BAG_MS = 2500, BEAT_MS = 5000;
const MAX_LINE = 30000;   // a ponte leva ~32 KB por pedido
const listeners = new Set();
const places = new Map();
const vers = new Map();       // lugar -> versão do que está aqui
const uses = new Map();       // item -> { auto, by }
let entries = [], byKey = new Map(), usesVer = '', ask = null, running = null, again = false, eu = 0, loadedOnce = false, metaSig = '', force = false;

const unhex = h => new TextDecoder().decode(Uint8Array.from(String(h || '').match(/../g) || [], x => parseInt(x, 16)));
export const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const emit = what => listeners.forEach(fn => { try { fn(what); } catch (e) { console.error('[Tudo]', e); } });
export const nameOf = id => DB.getItemInfo(id)?.identifiedDisplayName || `Item ${id}`;

async function request(line, timeout = 20000) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask('tudoui', line, timeout)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	try { return JSON.parse(text.slice(cut + 1)); } catch { throw Error('Resposta inválida do servidor.'); }
}

// ---------------------------------------------------------------- linhas
const metaCache = new Map();
function metaOf(id) {
	let m = metaCache.get(id);
	if (!m) { const g = ItemMeta.get(id); metaCache.set(id, m = { type: TYPE[g?.type] ?? 3, location: ItemMeta.locationMask(id), gear: !!g?.equip }); }
	return m;
}
const options = text => (text ? text.split('/').map(o => { const [index, value, param] = o.split('.').map(Number); return { index, value, param }; }) : []);
/** Linha do servidor -> { key, id, n, marks, item }. */
function decode([key, id, n, refine = 0, attr = 0, cards = [0, 0, 0, 0], grade = 0, opts = '', marks = 0, expire = 0]) {
	const m = metaOf(id);
	// só equipamento tem cópia diferente que importa; poção com a assinatura de quem fez (cartas 254...) ou ovo soma com os iguais, para não sair repetido
	if (!m.gear && !expire) return { key, id, n, marks, sig: String(id), fam: '', make: () => clientItem(id, n, m) };
	const plain = !(refine || attr || grade || opts || expire || marks & NAO_IDENT || cards.some(Boolean));
	const like = o => `${id}|${refine}|${attr}|${cards.join('.')}|${grade}|${o}|${marks & NAO_IDENT}|${expire}`;
	// fam: a mesma peça sem olhar os afixos (Juntar cópias); munição não tem afixo
	return { key, id, n, marks, sig: plain ? String(id) : like(opts), fam: m.gear && m.type !== 10 ? like('*') : '',
		make: () => clientItem(id, n, m, { refine, attr, cards, grade, opts, expire, known: !(marks & NAO_IDENT) }) };
}
const clientItem = (id, n, m, { refine = 0, attr = 0, cards = [0, 0, 0, 0], grade = 0, opts = '', expire = 0, known = true } = {}) => ({ ITID: id, IsIdentified: known ? 1 : 0, IsDamaged: attr ? 1 : 0, count: n, RefiningLevel: refine, attribute: attr,
	enchantgrade: grade, slot: { card1: cards[0], card2: cards[1], card3: cards[2], card4: cards[3] }, Options: options(opts), type: m.type, location: m.location, HireExpireDate: expire });
/** Item da Mochila do jogo, na mesma forma. A chave do servidor é o slot sem o +2 do pacote. */
function fromClient(it, worn) {
	const s = it.slot || {}, cards = [s.card1, s.card2, s.card3, s.card4].map(c => Number(c) || 0);
	const opts = (it.Options || []).filter(o => o && Number(o.index) > 0).map(o => `${o.index}.${o.value}.${o.param || 0}`).join('/');
	const marks = (it.IsIdentified ? 0 : NAO_IDENT) | (it.bindOnEquipType ? PRESO : 0) | (worn || it.WearState ? VESTIDO : 0) | (it.PlaceETCTab ? FAVORITO : 0);
	const row = decode([`s${it.index - 2}`, it.ITID, it.count || 1, it.RefiningLevel || 0, it.IsDamaged ? 1 : 0, cards, it.enchantgrade || 0, opts, marks, it.HireExpireDate || 0]);
	row.real = it;
	return row;
}
function ownRows() {
	const out = [], seen = new Set();
	const add = (it, worn) => { if (it?.ITID && !seen.has(it.index)) { seen.add(it.index); out.push(fromClient(it, worn)); } };
	try { (Inventory.list || []).forEach(it => add(it, false)); } catch { /* ainda não montada */ }
	try { (Equipment.getEquippedItems?.() || []).forEach(it => add(it, true)); } catch { /* idem */ }
	return out;
}

// ---------------------------------------------------------------- entradas
const usedText = by => OFICIOS.map(([, , k]) => by[k[0]]).filter(Boolean).flatMap(u => u[1].map(([x]) => (typeof x === 'number' ? nameOf(x) : x))).join(' ');
export const usesOf = id => uses.get(id);
function build() {
	const old = byKey;
	byKey = new Map();
	for (const p of places.values()) for (const r of p.rows || []) {
		let e = byKey.get(r.sig);
		if (!e) {
			e = old.get(r.sig);
			if (e) e.at = new Map();
			else {
				const item = r.make(), m = metaOf(r.id);
				delete item.count;
				e = { key: r.sig, id: r.id, fam: r.fam, item, at: new Map(), gear: m.gear, name: itemName(item) || nameOf(r.id), lv: m.gear ? ItemMeta.requiredLevel(item) || 0 : 0, less: m.gear ? ItemMeta.levelReduction(item) : 0, fit: new Map() };
				e.low = fold(e.name);
			}
			byKey.set(r.sig, e);
		}
		let at = e.at.get(p.key);
		if (!at) e.at.set(p.key, at = { n: 0, rows: [] });
		at.n += r.n;
		at.rows.push(r);
	}
	entries = [...byKey.values()];
	for (const e of entries) {
		const u = uses.get(e.id);
		if (e.u === u && e.auto) continue;
		e.u = u;
		e.auto = u?.auto || (e.gear ? [62] : [74]);
		e.text = `${e.low} ${u ? fold(usedText(u.by)) : ''}`;
	}
}

// ---------------------------------------------------------------- pedidos
function setPlaces(d) {
	eu = d.eu;
	const keep = new Set();
	const put = (key, data) => { keep.add(key); places.set(key, Object.assign(places.get(key) || { key, rows: null }, data)); };
	for (const [id, name, used, max, ver] of d.k) put(`k${id}`, { kind: 'k', id, server: unhex(name), used, max, ver });
	for (const [id, name, cls, lv, sex, state, used, ver, cart, cver] of d.m) {
		const who = { id, name: unhex(name), cls, lv, sex, state };
		put(`m${id}`, { kind: 'm', ...who, used, ver });
		if (cart) put(`c${id}`, { kind: 'c', ...who, used: cart, ver: cver });
	}
	for (const k of places.keys()) if (!keep.has(k)) { places.delete(k); vers.delete(k); }
}
const rowsSig = rows => (rows || []).map(r => `${r.key}:${r.sig}:${r.n}:${r.marks}`).join(' ');
async function read() {
	const d = await request('lugares');
	setPlaces(d);
	const sig = JSON.stringify([d.eu, d.u, d.k.map(k => k.slice(0, 4)), d.m.map(m => [...m.slice(0, 7), m[8]])]);
	let changed = force || !loadedOnce || sig !== metaSig;
	metaSig = sig;
	const own = places.get(`m${eu}`);
	let need = [...places.values()].filter(p => p !== own && (!p.rows || vers.get(p.key) !== p.ver)).map(p => p.key);
	if (need.length) changed = force = true;
	while (need.length) {
		const r = await request(`itens ${need.join(',')}`, 30000);
		if (!r.l.length) break;
		for (const [key, ver, rows] of r.l) {
			const p = places.get(key);
			if (p) { p.rows = rows.map(decode); vers.set(key, ver); }
		}
		need = r.falta;
	}
	if (own) {
		const now = ownRows();
		if (rowsSig(now) !== rowsSig(own.rows)) changed = true;
		own.rows = now;
	}
	if (!changed) return;
	force = true;   // se um pedido falhar daqui em diante, a próxima leitura refaz
	await readUses(d.u);
	build();
	force = false;
	loadedOnce = true;
	emit('all');
}
async function readUses(ver) {
	if (ver && ver !== usesVer) uses.clear();
	const ids = new Set();
	for (const p of places.values()) for (const r of p.rows || []) if (!uses.has(r.id)) ids.add(r.id);
	const list = [...ids];
	for (let at = 0; at < list.length; at += 3000) {
		const r = await request(`usos ${list.slice(at, at + 3000).join(',')}`, 30000);
		usesVer = r.v;
		for (const [id, auto, by = {}] of r.u) uses.set(id, { auto, by });
	}
}
export function load() {
	if (running) { again = true; return running; }
	running = (async () => {
		try { do { again = false; await read(); } while (again); } finally { running = null; }
	})();
	return running;
}

// A Mochila mudou (pegou, usou, vestiu, vendeu): só a parte dela é refeita, e só com a janela aberta.
let hooked = null, hookedSt = null, timer = 0, due = 0, last = 0, beat = 0, soon = 0, alive = () => false;
function wrap(ui, names, done) {
	for (const fn of names) {
		const orig = ui[fn];
		if (typeof orig === 'function') ui[fn] = function (...args) { const r = orig.apply(this, args); done(); return r; };
	}
}
/** Algo mudou fora daqui: lê de novo daqui a pouco (várias mudanças juntas viram uma leitura). */
export function loadSoon(wait = 600) {
	if (!alive() || !loadedOnce || soon) return;
	soon = setTimeout(() => { soon = 0; if (alive()) load().catch(() => {}); }, wait);
}
function tick() {
	if (!alive()) { clearInterval(beat); beat = 0; return; }
	if (!document.hidden && loadedOnce && !running && !KafraLote.busy()) load().catch(() => {});
}
export function watchBag(isAlive) {
	alive = isAlive;
	beat ||= setInterval(tick, BEAT_MS);
	const get = c => { try { return c.getUI?.() || null; } catch { return null; } };
	const ui = get(Inventory), st = get(Storage);
	if (ui && hooked !== ui) { wrap(ui, ['addItem', 'removeItem', 'updateItem', 'setItems'], () => bagSoon()); hooked = ui; }
	if (st && hookedSt !== st) { wrap(st, ['addItem', 'removeItem'], () => loadSoon()); hookedSt = st; }   // mexeu pela janela da Kafra
}
export function bagSoon(wait = BAG_MS) {
	if (!alive() || !loadedOnce) return;
	const now = Date.now(), at = now + Math.max(150, wait - (now - last));
	if (timer && due <= at) return;
	clearTimeout(timer);
	due = at;
	timer = setTimeout(() => {
		timer = 0;
		last = Date.now();
		if (!alive()) return;
		const own = places.get(`m${eu}`);
		if (!own) return;
		own.rows = ownRows();
		own.used = own.rows.length;
		build();
		emit('bag');
		if (own.rows.some(r => !uses.has(r.id))) readUses('').then(() => { build(); emit('bag'); }).catch(() => {});   // item novo na conta
	}, at - now);
}
export const rowOf = item => fromClient(item, false);
// lote da Kafra, de quem quer que seja: Guardar da Mochila, Organizar, Auto Store, Mercado, Alquimia...
KafraLote.ouvir(() => { bagSoon(0); loadSoon(250); });

const pageName = page => (page ? Paginas.name(page, places.get(`k${page}`)?.server) : 'Mochila');
/** Move linhas; o lote e o Desfazer são os da Kafra (KafraLote). Resolve { text, n, undo } ou rejeita com o motivo. */
export async function move(dest, rows) {
	const line = `mover ${dest} ${rows.map(r => `${r.place}:${r.key}.${r.id}.${r.n}`).join(',')}`;
	if (line.length > MAX_LINE) throw Error('São itens demais para um pedido só; mova em partes.');
	let head = null;
	const text = await KafraLote.pedir(rows.length, async () => {
		head = await request(line, 30000);
		return head.vao > 0 && !head.feito;
	}, pageName);
	bagSoon(0);
	if (alive()) load().catch(() => {});   // pedido da Kafra com esta janela fechada (#1693): ela lê ao abrir
	const n = text ? KafraLote.last()?.n || 0 : head.feito ? head.vao : 0;
	const left = [head.sem && `${head.sem} sem casa: escolha o depósito em Mandar para`, head.casa && `${head.casa} já ${head.casa === 1 ? 'está' : 'estão'} na casa`, head.cheio && `${head.cheio} com a casa cheia`].filter(Boolean).join('; ');
	return { n, undo: !!text && KafraLote.canUndo(), text: [text || (head.feito ? `${head.vao} ${head.vao === 1 ? 'item' : 'itens'} do carrinho para a Mochila.` : 'Nada foi movido.'), left && `${left}.`].filter(Boolean).join(' ') };
}
export async function undo() {
	const text = await KafraLote.undoLast(pageName);
	load().catch(() => {});
	return text;
}
Uso.onChange(() => emit('uso'));
Paginas.watch(() => emit('pages'));
// Editor de itens (nome, nível, lugar) e receitas do admin
window.addEventListener('ro-itemedit', () => { metaCache.clear(); byKey = new Map(); usesVer = ''; force = true; if (alive()) load().catch(() => {}); });

const Tudo = {
	load, loadSoon, move, undo, watchBag, bagSoon, rowOf, usesOf, nameOf, pageName, fold,
	get places() { return places; }, get entries() { return entries; }, get me() { return eu; }, get ready() { return loadedOnce; },
	setTransport: fn => { ask = fn; }, onChange: fn => { listeners.add(fn); return () => listeners.delete(fn); },
};
globalThis.__tudo = Tudo;
export default Tudo;
