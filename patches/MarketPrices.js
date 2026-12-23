/**
 * MarketPrices — preço base do Mercado Central por item, compartilhado (#209).
 *
 * É o mesmo "Preço base" do tooltip (S_P do npc/mercado.txt). Qualquer janela
 * pode ordenar por ele sem falar com o servidor por conta própria:
 *
 *   import MarketPrices from 'UI/Components/MarketPrices/MarketPrices.js';
 *   MarketPrices.want([501, 502]);          // pede os que faltam (lote, com atraso curto)
 *   MarketPrices.price(501);                // undefined = ainda não sabe; 0 = sem preço no mercado
 *   MarketPrices.onChange(() => redraw());  // chamado quando chegam preços novos
 *
 * Pedido: `@mercado <req> precos id,id,...` pela fila da MercadoWindow
 * (`__mercadoWindow.marketRequest`). Pela ponte por pacote (#776) cada lote leva até
 * 400 IDs (o NPC lê com `uibody`). Se o pedido for pelo chat, vale o LIMITE DO CHAT:
 * 254 bytes (CLAUDE.md, #196), lote de 20 IDs com a parte "precos ..." conferida em
 * BYTES (≤ 160); o servidor aceita até 40 assim.
 * Cache de 10 min por ID; falha espera 60 s antes de tentar de novo.
 * A MercadoWindow e o tooltip também alimentam o cache (`set`).
 * Instalado por scripts/mochila/item_grid.py. Doc: UI-PADROES.md → "Grade de itens".
 */
const TTL = 10 * 60 * 1000;
const RETRY = 60 * 1000;
const CHUNK = 20;
const MAX_BYTES = 160;
const BIG_CHUNK = 400;   // pela ponte por pacote (#776); o NPC aceita até 400 quando o pedido chega inteiro

const cache = new Map();    // id -> { p, at }
const failed = new Map();   // id -> quando falhou
const pending = new Set();
const listeners = new Set();
let timer = 0;
let running = false;

const encoder = new TextEncoder();
const bytes = text => encoder.encode(text).length;
const fresh = id => { const hit = cache.get(id); return !!hit && Date.now() - hit.at < TTL; };

/** Preço base por unidade: undefined = não sabe ainda; 0 = não negociado no mercado. */
export function price(id) { return cache.get(Number(id))?.p; }

/** Grava um preço que outra parte já recebeu do servidor. */
export function set(id, p) {
	id = Number(id) || 0;
	if (!id) return;
	cache.set(id, { p: Number(p) > 0 ? Number(p) : 0, at: Date.now() });
	failed.delete(id);
}

/** Pede os preços que faltam (ids ou itens). Junta pedidos próximos num lote. */
export function want(list) {
	const now = Date.now();
	for (const raw of list || []) {
		const id = Number(typeof raw === 'object' && raw ? raw.ITID : raw) || 0;
		if (!id || fresh(id) || pending.has(id)) continue;
		if (now - (failed.get(id) || 0) < RETRY) continue;
		pending.add(id);
	}
	if (pending.size && !running) {
		clearTimeout(timer);
		timer = setTimeout(flush, 250);
	}
}

/** Esquece os preços guardados (o mercado passou a negociar, ou deixou de negociar, um item): quem mostra pede de novo. */
export function clear() {
	cache.clear();
	failed.clear();
	notify();
}

/** Avisa quando chegam preços. Devolve a função que cancela o aviso. */
export function onChange(fn) {
	listeners.add(fn);
	return () => listeners.delete(fn);
}

function notify() {
	for (const fn of listeners) {
		try { fn(); } catch (e) { console.error('[MarketPrices]', e); }
	}
}

/** Lote de agora: pela ponte por pacote (#776) até 400 IDs num pedido; pelo chat, 20 IDs em 160 bytes. */
function chunkLimits() {
	const limit = globalThis.__ponte?.limit?.('mercado') ?? 0;
	return limit > 4000 ? { n: BIG_CHUNK, bytes: 4000 } : { n: CHUNK, bytes: MAX_BYTES };
}

function nextChunk() {
	const chunk = [], max = chunkLimits();
	let size = bytes('precos ');
	for (const id of pending) {
		if (chunk.length >= max.n) break;
		const add = bytes(String(id)) + (chunk.length ? 1 : 0);
		if (size + add > max.bytes) break;
		size += add;
		chunk.push(id);
	}
	for (const id of chunk) pending.delete(id);
	return chunk;
}

async function flush() {
	const request = globalThis.__mercadoWindow?.marketRequest;
	if (typeof request !== 'function') {
		const now = Date.now();
		for (const id of pending) failed.set(id, now);
		pending.clear();
		return;
	}
	running = true;
	let got = false;
	try {
		while (pending.size) {
			const chunk = nextChunk();
			if (!chunk.length) break;
			try {
				const parts = String(await request(`precos ${chunk.join(',')}`, 20000)).split('|');
				if (parts[0] !== 'ok') throw new Error(parts[1] || 'resposta inválida');
				const seen = new Set();
				for (const row of (parts[1] || '').split(';').filter(Boolean)) {
					const [id, p] = row.split(',').map(Number);
					set(id, p);
					seen.add(id);
				}
				for (const id of chunk) if (!seen.has(id)) set(id, 0);   // fora do mercado
				got = true;
			} catch (_e) {
				const now = Date.now();
				for (const id of chunk) failed.set(id, now);
			}
		}
	} finally {
		running = false;
	}
	if (got) notify();
}

const MarketPrices = { price, set, want, clear, onChange };
globalThis.__marketPrices = MarketPrices;
export default MarketPrices;
