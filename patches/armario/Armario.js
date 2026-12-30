/**
 * UI/Components/ArmarioWindow/Armario.js — a coleção de visuais da conta (épico 69), sem tela. A janela (ArmarioWindow.js), o selo no slot
 * (ItemBadges), a linha do tooltip, o menu do item, a Reciclagem e os filtros das grades leem daqui. Regras e protocolo: armario.hpp.
 *
 * Visual = lugar + View (o desenho): vários itens com o mesmo desenho são um visual só. Chave: "<lugar>.<view>", a mesma do servidor.
 *
 *   import Armario from 'UI/Components/ArmarioWindow/Armario.js';      // sem import (evita ciclo): globalThis.__armario
 *   Armario.look(item)            // { key, p, v } ou null (o item não aparece no personagem); p: 0 topo, 1 meio, 2 baixo, 3 capa, 4 efeito, 5 pegada (v = número do efeito, #1719)
 *   Armario.looks(item)           // tudo o que ele registra: o desenho e o efeito. `look` é o principal (o desenho, se houver)
 *   Armario.state(item)           // 'tem' | 'novo' | '' ('' = sem visual, não identificado, sem desenho no client ou coleção ainda não lida)
 *   await Armario.load()          // lê a coleção do servidor; Armario.data = { on, preco, camadas, auto, gm, me, have, wish, unseen, sets }
 *   await Armario.catalog()       // Map chave -> { key, p, v, ids } de todo visual que tem desenho no client
 *   await Armario.register(keys)  // registra na conta (não gasta o item); { n, z, keys: as que entraram }
 *   Armario.markSeen(keys)        // o jogador clicou: deixam de ser "Novo" (#1470, da conta, no servidor); sem keys = todos. data.unseen = Set de chaves; data.when = Map chave -> data de registro (s)
 *   await Armario.setAuto(on)     // registrar sozinho (#1386), da conta; devolve as chaves que entraram agora (ligar varre o que a conta já tem)
 *   await Armario.ask('vestir ...')   Armario.onChange(fn)   // fn('auto') = o servidor registrou sozinho
 */
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import EfeitoTela from 'UI/Components/ItemVisual/EfeitoTela.js';
import ItemVisual from 'UI/Components/ItemVisual/ItemVisual.js';
import ItemBadges from 'UI/Components/ItemBadges/ItemBadges.js';
import ItemMenu from 'UI/Components/ItemMenu/ItemMenu.js';
import ItemTooltip, { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import Camadas from 'Renderer/Entity/Camadas.js';

const CMD = 'armui';
/** Lugares na ordem do servidor; `part` = campo do CharSprite. */
export const PLACES = [
	{ id: 0, name: 'Cabeça, topo', short: 'Topo', part: 'accessory2', loc: 'Head_Top' },
	{ id: 1, name: 'Cabeça, meio', short: 'Meio', part: 'accessory3', loc: 'Head_Mid' },
	{ id: 2, name: 'Cabeça, baixo', short: 'Baixo', part: 'accessory', loc: 'Head_Low' },
	{ id: 3, name: 'Capa', short: 'Capa', part: 'robe', loc: 'Garment' },
	{ id: 4, name: 'Efeito', short: 'Efeito', part: '', loc: '' },
	{ id: 5, name: 'Pegada', short: 'Pegada', part: '', loc: '' },
];
/** Conjunto fixo do servidor: nada por cima do equipamento. */
export const ONLY_GEAR = 4000000000;
export const HIDDEN = -1;
/** Efeito e Pegada: não são peças; um de cada, fora das camadas. */
export const EFFECT = 4, PRINT = 5;
export const isFx = p => Number(p) >= EFFECT;

export const prefs = Preferences.get('Armario', { badge: true, wish: true }, 1.0);
const listeners = new Set();
let transport = null, loading = null, looks = new Map(), cat = null, catting = null;
export let data = null;

export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
function emit(why) {
	ItemBadges.refreshNew?.();
	for (const fn of listeners) { try { fn(why); } catch (error) { console.error('[Armario]', error); } }
}

export function setTransport(fn) { transport = fn; }
export async function ask(line, timeout) {
	const r = await call(CMD, line, timeout);
	if (/^(vestir|auto|salvar|ligar|camadas) /.test(line)) keepPiles(1500);
	return r;
}
/** Guarda no client as camadas dos personagens da conta: a seleção de personagem não tem como perguntar (#1297). */
let keeping = null;
function keepPiles(wait) {
	clearTimeout(keeping);
	keeping = setTimeout(() => call(CMD, 'pilhas').then(r => Camadas.remember(r.p, true)).catch(() => {}), wait);   // servidor antigo: fica o que já tinha
}
/** Pedido a outro módulo do servidor pelo mesmo transporte (ex.: onde cai, no Atlas). */
export async function call(cmd, line, timeout = 15000) {
	if (!transport) throw Error('Servidor indisponível.');
	const text = String(await transport(cmd, line, timeout)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '{}');
}

// ---------------------------------------------------------------- textos livres (nome de conjunto) em base64url, como nas builds
export const enc = s => { let b = ''; for (const x of new TextEncoder().encode(String(s).trim())) b += String.fromCharCode(x); return btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const dec = s => { try { return new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))); } catch { return ''; } };

// ---------------------------------------------------------------- visual de um item
const idOf = item => Number(item?.ITID ?? item) || 0;
const NO_LOOKS = [], FX_TYPES = new Set(['Armor', 'Weapon', 'Card']);
export const look = item => looksOf(item)[0] || null;
/** Mesma regra do servidor (armario.cpp, lugar_de e efeito_de): peça de armadura com View, de vários lugares vale o mais alto; e o efeito que o script liga. */
export function looksOf(item) {
	const id = idOf(item);
	if (!id) return NO_LOOKS;
	if (looks.has(id)) return looks.get(id);
	const out = [], m = ItemMeta.get(id), v = m?.type === 'Armor' && m.loc ? Number(ItemMeta.view(id)) || 0 : 0;
	if (v) {
		const locs = new Set(m.loc.map(n => n.replace(/^Costume_/, '')));
		const place = PLACES.find(p => p.loc && locs.has(p.loc));
		if (place) out.push({ key: `${place.id}.${v}`, p: place.id, v });
	}
	const fx = FX_TYPES.has(m?.type) ? ItemMeta.hatEffect(id) : 0;
	if (fx) { const p = ItemMeta.isFootprint(fx) ? PRINT : EFFECT; out.push({ key: `${p}.${fx}`, p, v: fx }); }
	looks.set(id, out);
	return out;
}
/** O desenho existe no client? Só responde depois do catalog() (antes, a dúvida não vira selo). */
const drawn = l => !!cat?.has(l.key);

export function state(item) {
	if (!data?.on) return '';
	const all = looksOf(item);
	if (!all.length || (typeof item === 'object' && item.IsIdentified !== undefined && !item.IsIdentified)) return '';
	const miss = all.filter(l => !data.have.has(l.key));
	return !miss.length ? 'tem' : miss.some(drawn) ? 'novo' : '';
}
/** O que ainda falta registrar deste item. */
const missing = item => looksOf(item).filter(l => !data?.have.has(l.key) && drawn(l));

/** Todo visual com desenho no client. Lido uma vez; `reset()` depois de o editor criar item ou desenho. */
export function catalog() {
	if (cat) return Promise.resolve(cat);
	return catting ||= (async () => {
		await Promise.all([ItemVisual.spriteIndex(), EfeitoTela.lua]);
		const all = new Map();
		for (const id of ItemMeta.ids()) for (const l of looksOf(id)) {
			const g = all.get(l.key);
			if (g) { if (isFx(l.p) && ItemMeta.get(id)?.type === 'Card') g.ids.unshift(Number(id)); else g.ids.push(Number(id)); }   // a carta dá nome ao efeito
			else all.set(l.key, { ...l, ids: [Number(id)] });
		}
		let known = false;
		for (const [key, g] of all) {
			if (isFx(g.p)) { if (!EfeitoTela.info(g.v)) all.delete(key); continue; }   // efeito que o client não conhece
			const s = ItemVisual.spriteState(g.ids[0]);
			if (s === 'unknown') continue;   // lista de sprites não veio: fica como está, para não esvaziar o armário
			known = true;
			if (s !== 'yes') all.delete(key);
		}
		if (known) cat = all;
		return all;
	})().finally(() => { catting = null; });
}
export function reset() { looks = new Map(); cat = null; }
/** Item editado no Editor de itens: o lugar ou o desenho dele pode ter mudado, e o catálogo é refeito na hora. Mudou só nome, bônus ou preço:
 *  fica como está. Avisa por onChange; `Armario.visuals` já é o novo. */
async function edited(ids) {
	if (!cat && !looks.size) return;   // ninguém usou ainda: vai ler certo na primeira vez
	const was = ids.map(id => (looks.get(id) || NO_LOOKS).map(l => l.key).join()), had = !!cat;
	for (const id of ids) looks.delete(id);
	if (ids.every((id, i) => looksOf(id).map(l => l.key).join() === was[i])) return;
	reset();
	if (data) { await load(); return; }   // o visual seguiu o item no servidor (#1329): a coleção e os conjuntos também mudaram
	if (!had) return;
	await catalog();
	emit();
}
window.addEventListener('ro-itemedit', event => { edited(event.detail?.ids || []).catch(error => console.error('[Armario]', error)); });

// ---------------------------------------------------------------- coleção
const setOf = c => ({ id: c[0], name: dec(c[1]) || `Conjunto ${c[0]}`, look: c.slice(2, 6), pile: c[6] || '', fx: [0, 0], who: String(c[7] || '').split(',').filter(Boolean).map(Number) });   // who: vazio = da conta; senão, só estes personagens (#1307)
export function load() {
	return loading ||= (async () => {
		const r = await ask('get');
		const map = rows => new Map(rows.map(([p, v, id]) => [`${p}.${v}`, id]));
		data = { on: !!r.on, preco: r.preco, camadas: r.camadas || 0, auto: !!r.sozinho, gm: !!r.gm, me: r.me, have: map(r.v), wish: map(r.d), sets: r.c.map(setOf), fx: !!r.fx,
			unseen: new Set((r.novos || []).map(([p, v]) => `${p}.${v}`).filter(k => !viewed.has(k))) };   // servidor antigo: nenhum
		for (const [id, ...fx] of r.fx || []) { const s = data.sets.find(x => x.id === id); if (s) s.fx = fx; }   // só os que têm efeito ou pegada
		data.when = new Map(r.v.map(([p, v], i) => [`${p}.${v}`, r.quando?.[i] || 0]));
		await catalog();
		// o servidor não sabe o que tem desenho: registrado sozinho sem sprite no client não conta nem aparece, até ganhar um
		for (const [key, id] of data.have) if (look(id)?.key === key && ItemVisual.spriteState(id) === 'no') { data.have.delete(key); data.unseen.delete(key); }
		emit();
		return data;
	})().finally(() => { loading = null; });
}
/** O que a conta tem agora: Map chave -> { n: cópias, extra: com refino, carta ou afixo, id: item com mais cópias }. */
export async function owned() {
	const out = new Map(), best = new Map();
	for (const [id, n, extra] of (await ask('tenho', 30000)).i) {
		for (const l of looksOf(id)) {
			const o = out.get(l.key) || { n: 0, extra: 0, id };
			o.n += n; o.extra += extra;
			if (n > (best.get(l.key) || 0)) { best.set(l.key, n); o.id = id; }
			out.set(l.key, o);
		}
	}
	return out;
}
/** Pede e relê a coleção; devolve a resposta e as chaves que entraram. */
async function gain(line) {
	const was = new Set(data?.have.keys());
	const r = await ask(line, 30000);
	await loading?.catch(() => {});   // uma leitura que já estava a caminho é de antes do pedido
	await load();
	return { ...r, keys: [...data.have.keys()].filter(k => !was.has(k)) };
}
export const register = keys => gain(`reg ${keys.join(',')}`);
export const setAuto = async on => (await gain(`sozinho ${on ? 1 : 0}`)).keys;

// "Novo" até o clique (#1470): some na tela na hora; o servidor fica sabendo em lote
const viewed = new Set();   // clicados que o servidor ainda não confirmou
let viewing = null;
async function sendViewed() {
	const keys = [...viewed];
	if (!keys.length) return;
	try { await ask(`visto ${keys.join(',')}`); for (const k of keys) viewed.delete(k); } catch (error) { console.warn('[Armario] visto', error.message); }   // sem resposta: vai junto no próximo clique
}
export function markSeen(keys = [...(data?.unseen || [])]) {
	const now = keys.filter(k => data?.unseen.delete(k));
	if (!now.length) return false;
	now.forEach(k => viewed.add(k));
	clearTimeout(viewing);
	viewing = setTimeout(sendViewed, 400);
	return true;
}
export async function wish(key, id, on) {
	await ask(`desejo ${key.replace('.', ' ')} ${id} ${on ? 1 : 0}`);
	if (on) data.wish.set(key, id); else data.wish.delete(key);
	emit();
}

// ---------------------------------------------------------------- selo, tooltip e menu do item
export function setPref(key, on) { prefs[key] = !!on; prefs.save?.(); emit(); }
ItemBadges.setNew?.(item => prefs.badge && state(item) === 'novo');
ItemTooltip.setArmario?.(item => {
	const s = state(item);
	return s ? { has: s === 'tem', wish: s === 'novo' && missing(item).some(l => data.wish.has(l.key)) } : null;
});

const fail = error => NotifyCenter.aviso({ icon: '⚠', title: 'Armário', text: error.message });
async function menuRegister(keys, name) {
	try {
		const r = await register(keys);
		NotifyCenter.aviso({ icon: '👒', title: 'Visual registrado', text: `${name}${r.z ? ` (−${r.z.toLocaleString('pt-BR')} z)` : ''}. O item continua com você.`, cls: 'rank' });
	} catch (error) { fail(error); }
}
ItemMenu.registrar((item, where) => {
	if (where === 'slot-inerte' || !data?.on) return [];
	const s = state(item), l = s && (missing(item)[0] || look(item));
	if (!l) return [];
	const id = idOf(item), name = itemName(id), mine = ['inventory', 'storage', 'equipment', 'cart'].includes(where), wished = data.wish.has(l.key);
	return [{
		label: 'Armário', icon: '👒', submenu: [
			{ label: 'Registrar o visual', disabled: s === 'tem' || !mine, hint: s === 'tem' ? 'Já está no Armário' : mine ? 'Guarda só o desenho; o item continua seu' : 'Só de um item que é seu', action: () => menuRegister(missing(item).map(x => x.key), name) },
			{ label: 'Provar', hint: 'Abre o Armário com este visual no seu personagem; só você vê', action: () => globalThis.__armarioWindow?.tryLook(l.key, id) },
			{ label: wished ? 'Tirar dos desejos' : 'Pôr nos desejos', disabled: s === 'tem', hint: s === 'tem' ? 'Já está no Armário' : 'Avisa quando cair ou aparecer no Mercado', action: () => wish(l.key, id, !wished).catch(fail) },
		],
	}];
}, { lugar: 'meio', ordem: 40 });

// ---------------------------------------------------------------- leitura no login e avisos do servidor
let conta = 0;
/** A cada mapa carregado (ArmarioIcon.onAppend): lê a coleção uma vez por conta, sem pressa. */
export function start() {
	if (!transport || !Session.Entity || (data && conta === Session.AID)) return;
	conta = Session.AID;
	setTimeout(() => load().then(() => keepPiles(500)).catch(() => { conta = 0; }), 3000);
}
/** "@@event armario auto <n> <item,item,...> <personagem>" (#1386): junta o que chega em sequência, relê a coleção e dá um aviso só. */
const arrived = { ids: new Set(), more: 0, who: '', timer: null };
function autoRegistered(rest) {
	const [n, ids, ...who] = rest.split(' '), list = ids.split(',').map(Number).filter(Boolean);
	list.forEach(id => arrived.ids.add(id));
	arrived.more += Math.max(0, Number(n) - list.length);   // o servidor manda até 30 itens
	arrived.who = who.join(' ');
	clearTimeout(arrived.timer);
	arrived.timer = setTimeout(async () => {
		const all = [...arrived.ids], more = arrived.more, wished = new Set(all.filter(id => looksOf(id).some(l => data?.wish.has(l.key))));
		arrived.ids.clear(); arrived.more = 0;
		try { await load(); } catch (error) { console.error('[Armario]', error); return; }
		emit('auto');
		const shown = all.filter(id => data.have.has(look(id)?.key)), total = shown.length + more;
		if (!total) return;   // só itens sem desenho no client
		const id = shown.find(x => wished.has(x)) || shown[0], names = shown.slice(0, 2).map(x => itemName(x));
		NotifyCenter.aviso({
			icon: '👒', cls: wished.size ? 'fav' : 'rank', click: id ? () => globalThis.__armarioWindow?.tryLook(look(id)?.key, id) : undefined,
			title: total > 1 ? `${total.toLocaleString('pt-BR')} visuais registrados` : wished.size ? 'Visual que você queria, já no Armário!' : 'Visual registrado',
			text: total > 1 ? `${names.join(', ')}${total > names.length ? ` e mais ${(total - names.length).toLocaleString('pt-BR')}` : ''}.` : `${names[0]}, com ${arrived.who}.`,
		});
	}, 1200);
}
/** "@@event armario pilha <id> <lista>" (camadas de um personagem à vista, Camadas.js), "@@event armario desejo <lugar> <view> <item> <personagem>" e "mercado <lugar> <view> <item> <preço>"; o resto é da janela. */
export function serverEvent(text) {
	if (text.startsWith('pilha ')) { Camadas.receive(text.slice(6)); return; }
	if (text.startsWith('auto ')) { autoRegistered(text.slice(5)); return; }
	if (text.startsWith('mudou ')) { keepPiles(4000); return; }   // troca sozinha
	const [kind, place, view, item, ...rest] = String(text).split(' ');
	if (kind !== 'desejo' && kind !== 'mercado') return;
	if (!prefs.wish) return;
	const id = Number(item), name = itemName(id);
	const open = () => (kind === 'mercado' ? globalThis.__mercadoRapido?.openFor?.(id, { aba: 'ofertas', acao: 'comprar' }) : globalThis.__armarioWindow?.tryLook(`${place}.${view}`, id));
	NotifyCenter.aviso({
		icon: '👒', cls: 'fav', click: open,
		title: kind === 'mercado' ? 'Desejo à venda no Mercado' : 'Visual que você queria!',
		text: kind === 'mercado' ? `${name}, a partir de ${Number(rest[0]).toLocaleString('pt-BR')} z` : `${name} está com ${rest.join(' ')}. ${data?.auto && !data.preco ? 'Entra no Armário quando for identificado.' : 'Registre no Armário.'}`,
	});
}
window.addEventListener('ro-mobvisual', reset);

const Armario = {
	PLACES, ONLY_GEAR, HIDDEN, EFFECT, PRINT, isFx, prefs, setPref, look, looks: looksOf, state, catalog, reset, load, owned, register, setAuto, markSeen, wish, ask, call, enc, dec, onChange, setTransport, serverEvent, start,
	get data() { return data; },
	/** O catálogo já lido (o mesmo Map do catalog()), ou null. */
	get visuals() { return cat; },
};
globalThis.__armario = Armario;
export default Armario;
