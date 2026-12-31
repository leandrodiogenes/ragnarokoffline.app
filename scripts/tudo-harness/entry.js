import Client from 'Core/Client.js';
import Renderer from 'Renderer/Renderer.js';
import Configs from 'Core/Configs.js';
import PACKETVER from 'Network/PacketVerManager.js';
import Storage from 'UI/Components/Storage/Storage.js';
import DB from 'DB/DBManager.js';
import Session from 'Engine/SessionStorage.js';
import UIManager from 'UI/UIManager.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import Equipment from 'UI/Components/Equipment/Equipment.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import KafraLote from 'UI/Components/KafraLote/KafraLote.js';
import 'UI/Components/KafraOrganizar/KafraOrganizar.js';
import 'UI/Components/InventarioPlus/InventarioPlus.js';
import win, { tudoIcon } from 'UI/Components/TudoWindow/TudoWindow.js';
import Tudo from 'UI/Components/TudoWindow/Tudo.js';
import Network from 'Network/NetworkManager.js';
import AutoSell from 'UI/Components/AutoSellWindow/AutoSellWindow.js';
import AutoStore from 'UI/Components/AutoSellWindow/AutoStoreWindow.js';
import Recicla from 'UI/Components/ReciclagemWindow/ReciclagemWindow.js';
import Caixa from 'UI/Components/CaixaWindow/CaixaWindow.js';
import 'UI/Components/RecycleBin/RecycleBin.js';
import ItemMarks from 'UI/Components/ItemMarks/ItemMarks.js';
import ItemMenu from 'UI/Components/ItemMenu/ItemMenu.js';
import Loja from 'UI/Components/LojaWindow/LojaWindow.js';
import Mercado from 'UI/Components/MercadoWindow/MercadoWindow.js';
import CartItems from 'UI/Components/CartItems/CartItems.js';
import 'UI/Components/KafraLote/LoteDestinos.js';
import previa from './previa-slot.js';

Renderer.width = innerWidth; Renderer.height = innerHeight;   // sem isto as janelas encolhem para caber numa tela de 0 px
const D = window.DADOS, copy = x => JSON.parse(JSON.stringify(x));
Configs.set?.('packetver', 20221005);
PACKETVER.value = 20221005;
// nomes: o itemInfo do jogo só chega com o GRF
const info = DB.getItemInfo.bind(DB), fake = new Map();
DB.getItemInfo = id => {
	const u = D.uses[id], real = info(id);
	if (!u) return real;
	if (!fake.has(id)) fake.set(id, { slotCount: 0, ...(real || {}), identifiedDisplayName: u[3], unidentifiedDisplayName: u[3], identifiedResourceName: `x${id}`, unidentifiedResourceName: `x${id}` });
	return fake.get(id);
};
// ícones: o client pede o .bmp do GRF pelo nome do recurso; aqui saem da folha de ícones da prévia
const sheet = new Image(), ready = new Promise(ok => { sheet.onload = ok; sheet.onerror = ok; });
sheet.src = 'dist/icones.webp';
const at = new Map(), urls = new Map();
for (const [id, u] of Object.entries(D.uses)) { const r = DB.getItemInfo(+id)?.identifiedResourceName; if (r && u[2] >= 0 && !at.has(r)) at.set(r, u[2]); }
for (const [page, n] of Object.entries(D.icons)) { const id = D.pages[`p${page}.icon`], r = id && DB.getItemInfo(+id)?.identifiedResourceName; if (r && n >= 0) at.set(r, n); }
Client.loadFile = (path, ok, bad) => {
	const m = /item\/(.*)\.bmp$/.exec(path), n = m && at.get(m[1]);
	if (n === undefined || n === null) { bad?.(); return; }
	ready.then(() => {
		if (!urls.has(n)) { const c = document.createElement('canvas'); c.width = c.height = 24; c.getContext('2d').drawImage(sheet, n % 50 * 24, Math.floor(n / 50) * 24, 24, 24, 0, 0, 24, 24); urls.set(n, c.toDataURL()); }
		ok(urls.get(n));
	});
};
Session.AID = 2000000; Session.GID = D.eu;
const me = D.chars.find(c => c[0] === D.eu);
Session.Entity = { job: me[2], _job: me[2], clevel: me[3], sex: me[4] === 'M' ? 1 : 0, weight: 41250, max_weight: 98700, GID: D.eu };
const P = D.places, eu = `m${D.eu}`;
/** A mochila do jogo, com os itens de quem joga. */
const toClient = (r, i) => ({ index: i + 2, ITID: r[1], count: r[2], RefiningLevel: r[3] || 0, IsDamaged: r[4] ? 1 : 0, IsIdentified: (r[8] & 1) ? 0 : 1, enchantgrade: r[6] || 0, PlaceETCTab: r[8] & 8 ? 1 : 0, WearState: 0, bindOnEquipType: 0, HireExpireDate: r[9] || 0,
	slot: r[5] ? { card1: r[5][0], card2: r[5][1], card3: r[5][2], card4: r[5][3] } : { card1: 0, card2: 0, card3: 0, card4: 0 }, Options: (r[7] || '').split('/').filter(Boolean).map(o => { const [index, value, param] = o.split('.').map(Number); return { index, value, param }; }), type: 3, location: 0 });
Inventory.selectUIVersion?.();
const ui = Inventory.getUI?.() || Inventory;
let bag = (P[eu] || []).filter(r => !(r[8] & 4)).map(toClient), next = bag.length + 50;
const TYPE = { Healing: 0, Usable: 2, Etc: 3, Armor: 4, Weapon: 5, Card: 6, Petegg: 7, Petarmor: 8, Ammo: 10, Delayconsume: 11, Shadowgear: 12, Cash: 18 };
for (const it of bag) { const m = globalThis.__itemMeta.get(it.ITID); it.type = TYPE[m?.type] ?? 3; it.location = globalThis.__itemMeta.locationMask(it.ITID); }
ui.prepare?.();
ui.list.length = 0;
ui.list.push(...bag);
bag = ui.list;
const gone = (index, n) => ui.removeItem(index, n);
Equipment.selectUIVersion?.();

// ---------------------------------------------------------------- servidor de mentira
const ver = {}, undoLog = [], K = { pins: new Map(), fica: new Map() };   // K: Sempre guardar em e Deixar na mochila
const hex = s => [...new TextEncoder().encode(s)].map(b => b.toString(16).padStart(2, '0')).join('');
const bump = k => { ver[k] = (ver[k] || 0) + 1; };
window.PEDIDOS = [];
window.FALHAR = 0;
const wait = ms => new Promise(ok => setTimeout(ok, ms));
function put(k, r, n) {   // soma na pilha igual ou abre outra
	const tail = JSON.stringify([r[1], ...r.slice(3)]), l = (P[k] ||= []), hit = r.length === 3 && l.find(x => JSON.stringify([x[1], ...x.slice(3)]) === tail);
	if (hit) hit[2] += n; else l.push([`r${9e6 + Math.floor(Math.random() * 1e6)}`, r[1], n, ...copy(r.slice(3))]);
	bump(k);
}
function toBag(r, n) {
	const hit = r.length === 3 && ui.list.find(b => b.ITID === r[1]);
	if (hit) ui.updateItem(hit.index, hit.count + n); else { const it = toClient([0, r[1], n, ...r.slice(3)], next++); const m = globalThis.__itemMeta.get(it.ITID); it.type = TYPE[m?.type] ?? 3; it.location = globalThis.__itemMeta.locationMask(it.ITID); ui.addItem(it); }
}
async function server(name, line) {
	const [verb, ...a] = line.split(' ');
	window.PEDIDOS.push(line.slice(0, 160));
	await wait(60);
	if (window.FALHAR > 0) { window.FALHAR--; throw Error('Sem resposta do servidor.'); }
	if (name === 'kafraui' && (verb === 'casas' || verb === 'fixar')) {
		if (verb === 'fixar') for (const id of a[1].split(',').map(Number)) if (+a[0]) K.pins.set(id, +a[0]); else K.pins.delete(id);
		return `ok|${JSON.stringify({ h: [], p: [...K.pins] })}`;
	}
	if (name === 'kafraui' && (verb === 'receita' || verb === 'fica')) {
		if (verb === 'fica') for (const id of a[1].split(',').map(Number)) if (a[0] === '-') K.fica.delete(id); else K.fica.set(id, +a[0]);
		return `ok|${JSON.stringify({ m: 0, o: 0, f: [...K.fica].map(([id, q]) => [id, q, 1]), a: [] })}`;
	}
	if (name === 'kafraui') return verb === 'paginas' ? `ok|${JSON.stringify({ p: Object.keys(P).filter(k => k[0] === 'k').map(k => [+k.slice(1), hex(k), P[k].length, 2500]) })}` : 'err|x';
	if (verb === 'lugares') {
		const n = k => (P[k] || []).length;
		return `ok|${JSON.stringify({ eu: D.eu, u: 'u1', k: Array.from({ length: 20 }, (_x, i) => [i + 1, hex(`Storage ${i + 1}`), n(`k${i + 1}`), 2500, `v${ver[`k${i + 1}`] || 0}`]),
			m: D.chars.map(c => [c[0], hex(c[1]), c[2], c[3], c[4], c[0] === D.eu ? 2 : 0, n(`m${c[0]}`), `v${ver[`m${c[0]}`] || 0}`, n(`c${c[0]}`), `v${ver[`c${c[0]}`] || 0}`]) })}`;
	}
	if (verb === 'itens') { const ks = a[0].split(','), l = [], falta = []; let size = 0; for (const k of ks) { if (size > 3e5) { falta.push(k); continue; } const rows = P[k] || []; size += JSON.stringify(rows).length; l.push([k, `v${ver[k] || 0}`, rows]); } return `ok|${JSON.stringify({ l, falta })}`; }
	if (verb === 'usos') return `ok|${JSON.stringify({ v: 'u1', u: a[0].split(',').map(id => { const u = D.uses[id]; return u ? [+id, u[0], u[1]] : [+id, [74]]; }) })}`;
	if (verb === 'mover') {
		let n = 0, q = 0, sem = 0;
		const back = [];
		for (const x of a[1].split(',')) {
			const [k, rest] = x.split(':'), [key, id, qtd] = rest.split('.');
			const dest = a[0] === 'a' ? ['k14', 'k15', 'k16', ''][+id % 4] : a[0];
			if (!dest) { sem++; continue; }
			let r, take;
			if (k === eu) { const it = ui.list.find(b => b.index - 2 === +key.slice(1)); if (!it) continue; take = Math.min(+qtd, it.count); r = [0, it.ITID, 0]; gone(it.index, take); }
			else { r = P[k].find(y => y[0] === key); if (!r) continue; take = Math.min(+qtd, r[2]); r[2] -= take; if (!r[2]) P[k].splice(P[k].indexOf(r), 1); bump(k); }
			if (dest === 'm') toBag(r, take); else put(dest, r, take);
			back.push([dest, k, copy(r), take]);
			n++; q += take;
		}
		if (n) { undoLog.push(back); setTimeout(() => KafraLote.serverEvent(`ok|${JSON.stringify({ n, q, fora: 0, cheio: 0, recusado: 0, de: 1, para: a[0] === 'm' ? 0 : +a[0].slice(1) || 14, undo: 1, volta: 0, lotes: 1, parou: 0 })}`), 80); }
		return `ok|${JSON.stringify({ vao: n, sem, casa: 0, cheio: 0 })}`;
	}
	return 'err|Pedido desconhecido.';
}
// ---------------------------------------------------------------- regras em lote (#1789), Caixa e Descartes (teste-regras.js)
const R = window.REGRAS = { sell: new Map(), store: new Map(), rec: new Map(), velho: 0, caixa: [], fora: [], reciclou: [] };
const varios = (lista, grava) => { let ok = 0; const nao = []; for (const x of lista.split(',')) if (grava(x)) ok++; else nao.push(parseInt(x, 10)); return `ok|${ok}|${nao.length}|${nao.length ? 'Item protegido.' : ''}|${nao.join(',')}`; };
const recList = () => ({ token: 't', max: 200, dust: 0, card: 0, locked: [], items: ui.list.filter(i => [4, 5, 6, 12].includes(i.type)).map(i => (i.type === 6 ? [i.index - 2, 5, 1, 1, 0, ''] : [i.index - 2, 10, 0, i.index % 4 ? 100 : 50, 0, ''])) });
async function regras(name, line) {
	const [op, ...a] = line.split(' ');
	window.PEDIDOS.push(`${name} ${line}`.slice(0, 200));
	await wait(15);
	if (op === 'setm' && R.velho) return 'err|Operacao desconhecida.';
	if (name === 'autosell') {
		if (op === 'list') return `ok|1|${[...R.sell].map(([id, v]) => `${id}:${v}`).join(',')}`;
		if (op === 'info') return `ok|${a.map(id => `${id}:3:${+id % 3 ? 10 : 0}`).join(',')}`;
		if (op === 'set') { R.sell.set(+a[0], `${a[1]}:${a[2]}:${a[3]}:${a[4]}`); return 'ok|x'; }
		if (op === 'setm') return varios(a[4], id => { if (+id % 11 === 0) return false; R.sell.set(+id, a.slice(0, 4).join(':')); return true; });
		return 'ok|';
	}
	if (name === 'autostore') {
		if (op === 'list') return `ok|1|${[...R.store].map(([id, v]) => `${id}:${v}`).join(',')}`;
		if (op === 'set') { R.store.set(+a[0], a.slice(1).join(':')); return 'ok|x'; }
		if (op === 'setm') return varios(a[6], x => { const [id, pg] = x.split(':'); R.store.set(+id, `${a.slice(0, 6).join(':')}:${pg}`); return true; });
		return 'ok|';
	}
	if (name === 'recui') {
		if (op === 'list') return `ok|${JSON.stringify(recList())}`;
		if (op === 'auto' && a[0] === 'setm') return varios(a[6], id => { R.rec.set(+id, [+id, +a[1], +a[2], +a[3], +a[4], +a[5], R.sell.has(+id) ? 1 : 0]); return true; });
		if (op === 'auto') return `ok|${JSON.stringify({ on: 0, rules: [...R.rec.values()], log: [] })}`;
		if (op === 'sel') { R.reciclou.push(...a[1].split(',')); return 'ok|1'; }
		if (op === 'go') return `ok|${JSON.stringify({ n: R.reciclou.length, dust: +a[2], card: +a[3] })}`;
	}
	if (name === 'caixa') {
		if (op === 'cfg') return 'ok|{"item":59910,"cap":6,"preco":1,"gm":0}';
		if (op === 'lista') return 'ok|[]';
		if (op === 'guardar') for (const x of a[1].split(',')) if (R.caixa.length < 6) { const i = ui.getItemByIndex(+x.split(':')[0]); R.caixa.push([R.caixa.length, i.ITID, i.count || 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 'u', []]); gone(i.index, i.count || 1); }
		return `ok|${JSON.stringify({ idx: 2, uid: '77', nome: '', cap: 6, usados: R.caixa.length, it: R.caixa, text: '' })}`;
	}
	if (name === 'vendaui') return op === 'lista' ? `ok|${JSON.stringify({ sid: 1, it: ui.list.filter(i => i.index % 5).map(i => [i.index, 10, i.ITID, i.count || 1]) })}` : 'ok|{}';
	if (name === 'mercado') { if (op === 'depositar') { const i = +a[0]; if (i % 7 === 0) return 'ok|err|Este item não vai para o Armazém.'; gone(i, +a[1]); return 'ok|ok|Guardado.'; } return 'ok|ok|'; }
	if (name === 'reciclar') { if (op === 'descartar') { R.fora.push(+a[0]); gone(+a[0], +a[1]); return 'ok|1'; } return 'ok|'; }
	if (name === 'kafraui') return op === 'onde' ? `ok|${JSON.stringify({ s: +a[0] % 5 + 1, r: 1, c: 0, n: '', h: [], t: [] })}` : 'err|x';
	return 'ok|';
}
for (const [w, nome] of [[AutoSell, 'autosell'], [AutoStore, 'autostore'], [Recicla, 'recui'], [Caixa, 'caixa'], [Loja, 'vendaui'], [Mercado, 'mercado']]) { w.setTransport?.((n, l) => regras(n || nome, l)); w.prepare?.(); }
globalThis.__recycleBin?.setTransport((n, l) => regras('reciclar', l));
win.setTransport(server);
UIManager.getComponent('KafraOrganizar')?.setTransport?.(server);
UiTheme.apply?.();
tudoIcon.prepare(); win.prepare(); tudoIcon.append();
Storage.selectUIVersion?.();
window.H = { ItemMenu, Loja, Mercado, CartItems, AutoSell, AutoStore, Recicla, Caixa, ItemMarks, K, toClient, TYPE, Network, UIManager, Storage, win, Tudo, UiTheme, KafraLote, Inventory, bag: () => ui.list, P, ui, gone, bump, icon: tudoIcon };
const t0 = performance.now();
win.open();
Tudo.onChange(w => { if (w === 'all' && !window.TEMPO) { window.TEMPO = Math.round(performance.now() - t0); } });
if (window.PREVIA_SLOT || /previa/.test(location.search)) { const stop = Tudo.onChange(w => { if (w === 'all') { stop(); previa(window.H); } }); }
