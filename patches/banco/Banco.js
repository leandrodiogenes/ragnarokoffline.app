/**
 * UI/Components/BancoWindow/Banco.js — de onde vem cada item (Banco de itens, épico 82), sem tela. Qualquer janela pode usar.
 * A conta é do servidor (banco.hpp): grupo, melhor caminho e motivo de cada item. Plano: ro-source/docs/banco-itens/PLANO.md.
 *
 *   import Banco from 'UI/Components/BancoWindow/Banco.js';      // sem import (evita ciclo): globalThis.__banco
 *   await Banco.load()          // lê do servidor; barato quando nada mudou
 *   Banco.state(id)             // 0 dá para conseguir | 1 depende de quest ou evento | 2 sem caminho hoje | -1 ainda não lido
 *   Banco.line(id)              // [título, detalhe]: o melhor caminho, ou o motivo, em poucas palavras
 *   Banco.dot(id)               // HTML da bolinha do grupo (classe bi-dot; o estilo é o DOT_CSS)
 *   Banco.open(id | { look })   // abre a janela num item ou num visual do Armário (chave "lugar.view")
 *   Banco.onChange(fn)          // a conta ou as marcas mudaram
 *
 *   why(id) -> { code, via, text } | null   chain(id) -> passos até o item   unlock(caixa) -> { items, ids }
 *   loja(id) -> 'so' só a loja de cash vende ou dá em pacote | 'dep' não está nela, mas depende de algo que só ela dá (#1866) | 'tb' nela e em outro lugar | ''
 *   vendido(id) -> está mesmo na loja ou num pacote dela ('so' ou 'tb'), dá para tirar   tirado(id) -> saiu da loja (#1853)   raiz(id) -> o item da loja de que um 'dep' depende
 *   mark(id) -> 0 | 1 quero incluir | 2 não quero   setMark(ids, v)   detail(id)   inside(caixa)   isBox(id)   created(id)
 */
import Session from 'Engine/SessionStorage.js';
import DB from 'DB/DBManager.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import ItemMenu from 'UI/Components/ItemMenu/ItemMenu.js';
import CaixasApi from 'UI/Components/CaixasWindow/CaixasApi.js';
import ItemEditLive from 'UI/Components/ItemEditor/ItemEditLive.js';
import { mapLabel } from 'UI/Components/Tooltips/MobTooltip.js';

const CMD = 'bancoui';
export const STATES = ['Dá para conseguir', 'Depende de quest ou evento', 'Sem caminho hoje'];
export const GLYPH = ['✓', '!', '×'];
export const DOT_CSS = `
.bi-dot{width:16px;height:16px;border-radius:50%;flex:none;display:inline-grid;place-items:center;font:700 11px/1 var(--ui-font);color:var(--ui-bg);background:var(--t)}
.bi-dot.s0{--t:var(--ui-ok)}.bi-dot.s1{--t:var(--ui-warn)}.bi-dot.s2,.bi-dot.s-1{--t:var(--ui-tx-3)}`;
/** Motivos: o nome no filtro e o que aparece na linha do item. A ordem é a do servidor. */
export const WHY = {
	npc: ['Só um NPC que pede itens', 'NPC que pede itens'], quest: ['Só em quest', 'quest'], event: ['Só em evento ligado', 'evento'], inst: ['Só em instância ou invocado', 'instância ou invocado'],
	none: ['Nada no servidor entrega', ''], evoff: ['Evento desligado', ''], nomob: ['Monstro que não nasce', 'não nasce em nenhum mapa'], swap: ['Troca que pede algo impossível', 'pede algo sem caminho'],
	closed: ['Caixa nossa desligada', 'a queda dela está desligada'], deact: ['Item desativado no Editor', ''],
};

let transport = null, loading = null, account = 0;
let data = null;             // { v, gm, group: Map id -> 0|1, why: Map, ways: { mob: Set... }, marks: Map, best: Map }
let vende = null;            // o que a loja vende ou dá de pacote em pacote; sai das listas de caixa (loadBoxes)
let boxes = null, unlocks = new Map(), details = new Map(), lookOrder = [];
const listeners = new Set();

export function setTransport(fn) { transport = fn; }
export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
function emit() { for (const fn of listeners) { try { fn(); } catch (error) { console.error('[Banco]', error); } } }

export async function ask(line, timeout = 20000, cmd = CMD) {
	if (!transport) throw Error('Servidor indisponível.');
	const text = String(await transport(cmd, line, timeout)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '{}');
}
const undelta = text => { let last = 0; return String(text || '').split('.').filter(Boolean).map(x => (last += parseInt(x, 36))); };

/** Lê a conta e as marcas. Mesma versão: nada muda. */
export function load() {
	return loading ||= (async () => {
		if (account !== Session.AID) { data = null; account = Session.AID; }   // as marcas são da conta
		const r = await ask(`tudo ${data?.v || 0}`);
		if (r.same) return data;
		const best = await ask('melhor');
		const group = new Map(), why = new Map(), marks = new Map(), ways = {};
		r.s.forEach((ids, s) => { for (const id of undelta(ids)) group.set(id, s); });
		for (const [id, c, via, t] of r.w) why.set(id, { code: r.c[c], via, text: r.t[t] || '' });
		for (const [k, ids] of Object.entries(r.k)) ways[k] = new Set(undelta(ids));
		r.m.forEach((ids, n) => { for (const id of undelta(ids)) marks.set(id, n + 1); });
		const loja = new Map();
		(r.lo || []).slice(0, 2).forEach((ids, n) => { for (const id of undelta(ids)) loja.set(id, n ? 'tb' : 'so'); });
		data = { v: r.v, gm: !!r.gm, group, loja, fora: new Set(undelta(r.lo?.[2])), why, ways, marks, best: new Map(best.b.map(([id, k, a, n, map]) => [id, { k: best.k[k], a, n, map: map || '', t: best.t }])) };
		lookOrder = r.c;
		const tinha = boxes;
		details = new Map(); unlocks = new Map(); boxes = vende = null;
		if (tinha) await loadBoxes().catch(() => {});   // quem já usava as caixas não fica sem elas a cada mudança
		emit();
		return data;
	})().finally(() => { loading = null; });
}
/** Alguma coisa mudou no servidor: relê se alguém já usava. Junta avisos próximos. */
let later = null;
export function refresh() { if (!data) return; clearTimeout(later); later = setTimeout(() => load().catch(() => {}), 600); }
CaixasApi.onChange(refresh);
ItemEditLive.onChange(refresh);
window.addEventListener('ro-drops', refresh);

// ---------------------------------------------------------------- consultas
export const ready = () => !!data;
export const isGM = () => !!data?.gm;
export const state = id => (data ? data.group.get(Number(id)) ?? 2 : -1);
export const dot = s => `<span class="bi-dot s${s}" title="${STATES[s] || 'Lendo do servidor'}">${GLYPH[s] || '·'}</span>`;
export const why = id => { const s = state(id); return s < 1 ? null : data.why.get(Number(id)) || { code: 'none', via: 0, text: '' }; };
export const codeRank = code => lookOrder.indexOf(code);
export const from = (id, way) => !!data?.ways[way]?.has(Number(id));
/** A loja de cash e este item: 'so' = só ela vende ou dá em pacote; 'dep' = não está nela, mas pede algo que só ela dá; 'tb' = nela e em outro lugar; '' = nada a ver. */
export const loja = id => { const l = data?.loja.get(Number(id)) || ''; return l === 'so' && vende && !vende.has(Number(id)) ? 'dep' : l; };
export const vendido = id => { const l = loja(id); return l === 'so' || l === 'tb'; };
export const tirado = id => !!data?.fora.has(Number(id));
export const mark = id => data?.marks.get(Number(id)) || 0;
export const created = id => id >= 2900000 && id < 3000000;
/** Rascunho 0, ativo 1, desativado 2; null = item do jogo. */
export const editState = id => (created(id) ? ItemEditLive.stateOf(id) : null);
export function name(id) {
	const n = DB.getItemInfo(id)?.identifiedDisplayName;
	return n && !/^(unknown item|undefined)$/i.test(n) ? n : `Item #${id}`;
}
export async function setMark(ids, v) {
	for (let i = 0; i < ids.length; i += 2000) await ask(`marca ${v} ${ids.slice(i, i + 2000).join(',')}`);
	for (const id of ids) if (v) data.marks.set(id, v); else data.marks.delete(id);
	emit();
}

const fmt = n => Number(n).toLocaleString('pt-BR');
/** "12%", "1 em 1.300", ou o que não é número (ver banco.hpp). `ppm` = partes por milhão. */
export function chance(ppm) {
	if (ppm === -1) return 'você escolhe';
	if (ppm === -2 || ppm === null || ppm === undefined) return 'sem dado';
	if (ppm === -3) return 'pela classe e nível';
	const p = ppm / 1e6;
	return p <= 0 ? 'mínima' : p >= .5 ? `${fmt(Math.round(p * 100))}%` : `1 em ${fmt(p > .02 ? Math.round(1 / p) : +(1 / p).toPrecision(2))}`;
}
function bestLine(id) {
	const b = data.best.get(id);
	if (!b) return ['Dá para conseguir', ''];
	const t = b.t[b.a] || '', at = b.map ? mapLabel(b.map) : '';
	switch (b.k) {
		case 'mob': return [t, `monstro, ${chance(b.n)}`];
		case 'map': return [at, `qualquer monstro do mapa, ${chance(b.n)}`];
		case 'any': return ['Monstros', `${chance(b.n)} por abate`];
		case 'own': return [name(b.a), `caixa nossa, ${chance(b.n)}`];
		case 'box': return [name(b.a), `caixa, ${chance(b.n)}`];
		case 'cash': return ['Loja de cash', `${fmt(b.n)} pontos`];
		case 'shop': return [t || 'Loja de NPC', `${fmt(b.n)} z${at ? `, ${at}` : ''}`];
		case 'barter': return ['Troca com NPC', at || t];
		case 'synth': return [b.a ? name(b.a) : 'Síntese', 'síntese'];
		case 'craft': return ['Fabricação', t];
		case 'hunt': return ['Caçadas', 'prêmio'];
		case 'ach': return ['Conquista', t];
		case 'npc': return [t || 'NPC', `pede itens${at ? `, ${at}` : ''}`];
		default: return [t || 'Dá para conseguir', at];
	}
}
/** O melhor caminho ou o motivo, em duas linhas curtas. */
export function line(id) {
	id = Number(id);
	const s = state(id);
	if (s < 0) return ['Lendo…', ''];
	if (!s) return bestLine(id);
	const w = why(id), by = w.via && w.code !== 'none' ? 'por caixa, ' : '';
	switch (w.code) {
		case 'none': return w.via ? ['Caixa que ninguém entrega', name(w.via)] : ['Nada entrega', ''];
		case 'evoff': return ['Evento desligado', by + w.text];
		case 'swap': return ['Troca impossível', by + 'pede algo sem caminho'];
		case 'closed': return ['Caixa nossa desligada', by ? `por caixa, ${name(w.via)}` : ''];
		case 'deact': return ['Desativado no Editor', by ? name(w.via) : ''];
		default: return [w.text || 'NPC', by + WHY[w.code][1]];
	}
}
/** Passos até o item, da causa ou da origem para cá: [{ id: caixa ou 0, title, sub }]. O item não entra. */
export function chain(id) {
	id = Number(id);
	const out = [], s = state(id);
	if (s > 0) {
		const w = why(id), hop = [];
		for (let c = w.via, n = 0; c && n < 9; n++) { hop.unshift(c); c = why(c)?.via; }
		if (w.code !== 'none') { const l = line(hop[0] || id); out.push({ id: 0, title: l[0], sub: l[1] }); }
		hop.forEach((b, i) => out.push({ id: b, title: name(b), sub: w.code === 'none' && !i ? 'ninguém entrega esta caixa' : 'caixa' }));
		return out;
	}
	for (let cur = id, n = 0; n < 7; n++) {
		const b = data.best.get(cur);
		if (!b) break;
		if (b.k === 'box' || b.k === 'own') { out.unshift({ id: b.a, title: name(b.a), sub: b.n >= 0 ? `${chance(b.n)} ao abrir` : chance(b.n) }); cur = b.a; continue; }
		const l = bestLine(cur);
		out.unshift({ id: b.k === 'synth' ? b.a : 0, title: l[0], sub: l[1] });
		break;
	}
	return out;
}

// ---------------------------------------------------------------- caixas
/** Caixa -> o que ela pode dar, pelas listas do `@caixasui vem`. Lido uma vez por versão da conta. */
let boxing = null;
export function loadBoxes() {
	if (boxes) return Promise.resolve(boxes);
	return boxing ||= (async () => {
		const got = await ask('vem', 20000, CaixasApi.CMD), out = new Map();
		for (const x of String(got.j || '').split(';').filter(Boolean)) {
			const [who, ids] = x.split(':'), list = undelta(ids);
			for (const b of who.split('.')) out.set(parseInt(b, 36), list);
		}
		for (const [k, ids] of Object.entries(got.n || {})) { const b = CaixasApi.iconOf(k); out.set(b, [...new Set([...(out.get(b) || []), ...undelta(ids)])]); }
		boxes = out; unlocks = new Map();
		// a mesma conta do servidor (Model::loja, banco.cpp): o vendido e, de caixa em caixa, o que sai das que só a loja dá
		const todo = [...(data?.ways.cash || [])];
		vende = new Set(todo);
		while (todo.length) { const b = todo.pop(); if (data.loja.get(b) === 'so') for (const it of out.get(b) || []) if (!vende.has(it)) { vende.add(it); todo.push(it); } }
		return out;
	})().finally(() => { boxing = null; });
}
export const boxesReady = () => !!boxes;
export const isBox = id => !!boxes?.has(Number(id));
/** O que passaria a dar para conseguir se esta caixa desse: ids, passando de caixa em caixa. Vazio = nada, ou a caixa já dá. */
export function unlock(id) {
	id = Number(id);
	if (!boxes || state(id) < 1 || !boxes.has(id)) return [];
	let got = unlocks.get(id);
	if (!got) {
		const seen = new Set(), todo = [id];
		while (todo.length) for (const it of boxes.get(todo.pop()) || []) if (it !== id && !seen.has(it) && state(it) > 0) { seen.add(it); todo.push(it); }
		unlocks.set(id, got = [...seen]);
	}
	return got;
}

// ---------------------------------------------------------------- ficha
const cached = (key, line) => { let p = details.get(key); if (!p) { p = ask(line); details.set(key, p); p.catch(() => details.delete(key)); } return p; };
export const detail = id => cached(`i${id}`, `item ${id}`);
export const inside = id => cached(`d${id}`, `dentro ${id}`);

/** De que item da loja um 'dep' depende: sobe por caixas, NPCs que pedem e trocas até achar um que só ela dá. 0 = não achei. */
export async function raiz(id) {
	const visto = new Set([Number(id)]), fila = [...visto];
	for (let i = 0; i < fila.length && i < 60; i++) {
		const d = await detail(fila[i]), de = [...(d.box || []).map(r => r[0]), ...(d.own || []).map(r => r[1]), ...(d.npc || []).flatMap(r => r[6] || []), ...(d.swap || []).flatMap(r => [...(r[0] === 'synth' ? [r[1]] : []), ...(r[3] || []).map(x => x[0])])];
		for (const x of de) { if (loja(x) === 'so') return x; if (loja(x) === 'dep' && !visto.has(x)) { visto.add(x); fila.push(x); } }
	}
	return 0;
}

export function open(target) { globalThis.__bancoWindow?.openAt?.(target); }
ItemMenu.registrar((item, where) => {
	const id = Number(item?.ITID ?? item) || 0;
	if (!id || where === 'slot-inerte' || !transport || (typeof item === 'object' && item.IsIdentified !== undefined && !item.IsIdentified)) return [];
	const s = state(id);
	return [{ label: 'Onde conseguir…', icon: '🔎', hint: s < 0 ? 'Abre o Banco de itens' : `${STATES[s]}: ${line(id).filter(Boolean).join(', ')}`, action: () => open(id) }];
}, { lugar: 'meio', ordem: 30 });

const Banco = { STATES, WHY, DOT_CSS, setTransport, onChange, ask, load, refresh, ready, isGM, state, dot, why, codeRank, from, loja, vendido, raiz, tirado, mark, setMark, created, editState, name, chance, line, chain, loadBoxes, boxesReady, isBox, unlock, detail, inside, open, get data() { return data; } };
globalThis.__banco = Banco;
export default Banco;
