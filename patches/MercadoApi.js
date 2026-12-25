/**
 * UI/Components/MercadoWindow/MercadoApi.js — a conversa com o Mercado Central, compartilhada (#1019).
 *
 * Uma fila só para todas as janelas do Mercado (Mercado Central, Mercado do item, MarketPrices, tooltip): os pedidos
 * vão um por vez, com um respiro entre eles. Vários @mercado colados (lista + preços + saldo...) se perdiam no caminho.
 *
 *   import MercadoApi from './MercadoApi.js';
 *   MercadoApi.ready()                       // true quando a ponte entregou o transporte (dentro do jogo)
 *   await MercadoApi.request('ofertas 501')  // texto cru "ok|..." do NPC/motor (comando `mercado`)
 *   await MercadoApi.raw('kafraui', linha)   // outro comando pela mesma ponte (sem a fila)
 *   await MercadoApi.refOf(501, refino)      // { P, min, npc, bid, bidq, dem, extra } | null; extra: o que o refino soma (#1281)
 *   await MercadoApi.ofertas(501)            // [{ person, slot, qty, price, item, closes, seller }] em ordem de preço
 *   await MercadoApi.meus()                  // { saldo, zeny, an:[...], or:[...], hi:[...], max }
 *   await MercadoApi.ordens()                // ordens dos comerciantes: [{ person, slot, id, qty, price, P, npc, seller }]
 *   await MercadoApi.acao('comprarm 3 12 1 500')   // { ok, text } para as ações (comprar, anunciar, ordem, cancelar...)
 *
 * O transporte chega pela ponte por pacote (`setTransport` da MercadoWindow, registrada no ExtensionBridge) e é repassado
 * aqui. Quem precisa do Mercado importa este módulo, não a janela. Guia: UI-PADROES.md → "Falar com o servidor".
 */
import DB from 'DB/DBManager.js';
import UIManager from 'UI/UIManager.js';

const CMD = 'mercado';
let ask = null;
let queue = Promise.resolve();

export function setTransport(fn) { ask = fn; }
export const ready = () => !!ask;

/** Pedido pela fila do Mercado. Erro diz QUAL pedido ficou sem resposta (diagnóstico). */
export function request(line, timeout = 15000) {
	if (!ask) return Promise.reject(new Error('Servidor indisponível.'));
	const run = queue.then(async () => {
		const t0 = performance.now();
		try {
			const out = String(await ask(CMD, line, timeout));
			const ms = Math.round(performance.now() - t0);
			if (ms > 2000) console.warn(`[Mercado] @mercado ${line.split(' ')[0]} respondeu em ${ms} ms`);
			return out;
		} catch (e) {
			throw new Error(`Sem resposta do servidor para "${line.split(' ')[0]}" em ${Math.round(timeout / 1000)} s. Tente de novo.`);
		} finally { await new Promise(r => setTimeout(r, 80)); }
	});
	queue = run.catch(() => {});   // uma falha não trava a fila
	return run;
}

/** Outro comando de janela pela mesma ponte (ex.: `kafraui`), fora da fila do Mercado. */
export async function raw(cmd, line, timeout = 20000) {
	if (!ask) throw Error('Servidor indisponível.');
	return String(await ask(cmd, line, timeout));
}

// ---------------------------------------------------------------------------- itens como o client os guarda
/** "id.valor.param/..." -> Options[1..5] como o client guarda. */
export function parseOptions(text) {
	const out = [];
	for (let i = 1; i <= 5; i++) out[i] = { index: 0, value: 0, param: 0 };
	String(text || '').split('/').filter(Boolean).slice(0, 5).forEach((o, i) => {
		const [index, value, param] = o.split('.').map(Number);
		out[i + 1] = { index, value, param };
	});
	return out;
}

/** O item como o inventário o guarda (nome com refino/cartas, tooltip). */
export function asClientItem(id, refine, attr, cards, opts, count, type) {
	return {
		ITID: id, IsIdentified: 1, IsDamaged: 0, count: count || 1,
		RefiningLevel: refine || 0, attribute: attr || 0,
		slot: { card1: cards[0] || 0, card2: cards[1] || 0, card3: cards[2] || 0, card4: cards[3] || 0 },
		Options: parseOptions(opts), type: Number.isFinite(type) ? type : DB.getItemInfo(id)?.type,
	};
}

/**
 * Trava de venda dos favoritos (botão da aba Fav do inventário): 1 = ligada.
 * Com ela, itens da aba Fav não aparecem para vender e o servidor os recusa.
 */
export function saleLock() {
	try { return UIManager.getComponent('Inventory')?.npcsalelock ? 1 : 0; } catch (e) { return 0; }
}

// ---------------------------------------------------------------------------- leituras
/** precoref <item>: preço de mercado, menor oferta, NPC paga, melhor ordem fake (preço e qtd), compradores por dia. */
export async function refOf(id, refino = 0) {
	try {
		const p = (await request(`precoref ${id}${refino > 0 ? ` ${refino}` : ''}`)).split('|');
		if (p[0] !== 'ok') return null;
		return { P: +p[1], min: +p[2], npc: +p[3], bid: +p[4], bidq: +p[5], dem: +p[6], extra: +p[8] || 0 };   // servidor sem #1281 não manda: 0
	} catch (e) { return null; }
}

/** Resposta de `ofertas <item>` -> anúncios em ordem de preço (person 0 = anúncio seu). */
export function parseOfertas(text) {
	const p = String(text).split('|');
	if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida.');
	return (p[2] || '').split(';').filter(Boolean).map(r => {
		const c = r.split(':');
		return {
			person: +c[0], slot: c[1], qty: +c[2], price: +c[3],
			item: asClientItem(+p[1], +c[4], +c[5], [+c[6], +c[7], +c[8], +c[9]], c[10], +c[2]),
			closes: +c[11] || 0,
			seller: c.slice(12).join(':'),
		};
	}).sort((a, b) => a.price - b.price);
}
export async function ofertas(id) { return parseOfertas(await request(`ofertas ${id}`)); }

/** `meus`: saldo, zeny na mão, seus anúncios, suas ordens, histórico e anuncios_max. */
export function parseMeus(text) {
	const p = String(text).split('|');
	if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida.');
	return {
		saldo: +p[1], zeny: +p[2],
		// n:item:qtd:preço:ref:atr:c1:c2:c3:c4:opções:criado
		an: (p[3] || '').split(';').filter(Boolean).map(r => {
			const c = r.split(':');
			return { n: c[0], item: asClientItem(+c[1], +c[4], +c[5], [+c[6], +c[7], +c[8], +c[9]], c[10], +c[2]), qty: +c[2], price: +c[3], at: +c[11] };
		}),
		or: (p[4] || '').split(';').filter(Boolean).map(r => {
			const c = r.split(':');
			return { n: c[0], id: +c[1], qty: +c[2], price: +c[3], at: +c[4] };
		}),
		hi: (p[5] || '').split(';').filter(Boolean).map(r => {
			const c = r.split(':');
			return { at: +c[0], tipo: c[1], id: +c[2], qty: +c[3], price: +c[4] };
		}).sort((a, b) => b.at - a.at),
		max: +p[6] || 0,
	};
}
export async function meus() { return parseMeus(await request('meus')); }

/** `ordens`: ordens de compra dos comerciantes (pessoa:slot:item:qtd:preço:preço de mercado:npc paga:nome). */
export function parseOrdens(text) {
	const p = String(text).split('|');
	if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida.');
	return (p[1] || '').split(';').filter(Boolean).map(r => {
		const c = r.split(':');
		return { person: +c[0], slot: c[1], id: +c[2], qty: +c[3], price: +c[4], P: +c[5], npc: +c[6], seller: c.slice(7).join(':') };
	});
}
export async function ordens() { return parseOrdens(await request('ordens')); }

// ---------------------------------------------------------------------------- ações
/** Ação com resposta "ok|texto" ou "err|texto": nunca lança; devolve { ok, text, parts }. */
export async function acao(line, timeout = 15000) {
	try {
		const parts = (await request(line, timeout)).split('|');
		return { ok: parts[0] === 'ok', text: parts.slice(1).join('|'), parts };
	} catch (e) { return { ok: false, text: e.message, parts: [] }; }
}

const MercadoApi = { setTransport, ready, request, raw, parseOptions, asClientItem, saleLock, refOf, parseOfertas, ofertas, parseMeus, meus, parseOrdens, ordens, acao };
export default MercadoApi;
