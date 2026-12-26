/**
 * UI/Components/Tooltips/WorldData.js — dados de monstros e mapas para os tooltips (#371, #375).
 *
 * Um lugar só, para qualquer janela mostrar o tooltip sem ter o Atlas ou o Bestiário abertos:
 *  - catálogo e conta do Atlas (@atlasui cat / data): a AtlasWindow é a dona e se registra com setAtlas (ela já lê);
 *    sem a janela aberta, o primeiro tooltip pede a leitura (uma vez por sessão);
 *  - ficha do mapa (@atlasui map <mapa>): drops por 100 abates, Álbum, histórico; o mesmo cache da janela do Atlas;
 *  - ficha do monstro (@bestui get <id>): atributos, drops, mapas; 10 min de cache;
 *  - ranks do Bestiário (@bestui list): abates da conta; 2 min de cache;
 *  - personagem: nível (Session), HIT e FLEE (janela Atributos, que recebe os pacotes mesmo fechada).
 * Pedidos de tooltip só saem se o mouse ficar 250 ms (passar o mouse numa lista não vira dezenas de pedidos).
 * Transporte: o mesmo do Atlas (Windows.request), que serve para qualquer comando.
 */
import Session from 'Engine/SessionStorage.js';
import UIManager from 'UI/UIManager.js';
import MapRenderer from 'Renderer/MapRenderer.js';

const ASK_DELAY = 250;
let ask = null;
let atlas = null;   // provedor da AtlasWindow
let mvpFn = null;   // provedor das Caçadas (MVP vivo/morto)
const listeners = new Set();
const emit = (what, key) => { for (const fn of listeners) { try { fn(what, key); } catch (error) { console.error('[WorldData]', error); } } };

async function request(cmd, line, timeout = 15000) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask(cmd, line, timeout)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '0');
}

/**
 * Cache com pedido atrasado. get(key, want) devolve o dado (ou null) e, se não tem, pede depois de ASK_DELAY
 * quando want() ainda for verdade. Ao chegar: emit(nome, key).
 */
function lazyCache(name, ttl, fetch) {
	// failed: key -> { until, n }. Pedido que falhou (ex.: feito no meio da troca de mapa) espera um pouco e,
	// quando a espera acaba, AVISA de novo (emit) para quem desenha pedir outra vez. Antes o aviso só saía na
	// hora da falha, com a espera ainda valendo, e a tela ficava em "lendo os drops…" para sempre.
	const hit = new Map(), asking = new Set(), failed = new Map();
	let wait = 0;
	const cooling = key => Date.now() < (failed.get(key)?.until || 0);
	const go = (key, force = false) => {
		if (asking.has(key)) return;
		asking.add(key);
		Promise.resolve(fetch(key, force)).then(data => { hit.set(key, { at: Date.now(), data }); failed.delete(key); })
			.catch(() => {
				const n = (failed.get(key)?.n || 0) + 1, ms = Math.min(30000, 3000 * 2 ** (n - 1));   // 3 s, 6 s, 12 s… até 30 s
				failed.set(key, { until: Date.now() + ms, n });
				setTimeout(() => emit(name, key), ms + 50);
			})
			.finally(() => { asking.delete(key); emit(name, key); });
	};
	return {
		get(key, want = () => true, now = false) {
			const h = hit.get(key);
			if (h && Date.now() - h.at < ttl) return h.data;
			if (!ask || asking.has(key) || cooling(key)) return h?.data ?? null;
			if (now) go(key);
			else { clearTimeout(wait); wait = setTimeout(() => { if (want()) go(key); }, ASK_DELAY); }
			return h?.data ?? null;
		},
		peek: key => hit.get(key)?.data ?? null,
		set(key, data) { hit.set(key, { at: Date.now(), data }); },
		loading: key => asking.has(key),
		/** Pede de novo agora, sem esperar a validade nem a espera de falha (botão de recarregar). */
		refresh(key) { if (!ask) return; failed.delete(key); go(key, true); emit(name, key); },
		failedRecently: key => cooling(key),
		clear() { hit.clear(); },
	};
}

const mobs = lazyCache('mob', 600000, id => request('bestui', `get ${id}`));
const maps = lazyCache('map', 60000, (id, force) => (atlas?.detail ? atlas.detail(id, force) : request('atlasui', `map ${id}`)));
const ranks = lazyCache('ranks', 120000, () => request('bestui', 'list').then(raw => {
	const kills = new Map(raw.kills.map(([id, n]) => [id, n]));
	return { kills, c: raw.c || [], m: raw.m || [] };
}));

// ---------------------------------------------------------------- catálogo e conta (Atlas)
let catLoading = null, acctLoading = null, catFails = 0, acctFails = 0;
// Falhou (#947): solta a trava em 3 s e AVISA, para a tela que espera pedir de novo (antes ela ficava em "Lendo…" até algo
// redesenhar). Depois de 3 falhas seguidas, a espera volta a 30 s: servidor mudo não vira laço de pedidos.
function needCat() {
	if (atlas?.cat() || catLoading || !ask) return;
	catLoading = Promise.resolve(atlas?.loadCat?.()).then(() => { catFails = 0; emit('cat'); setTimeout(() => { catLoading = null; }, 30000); },
		() => { setTimeout(() => { catLoading = null; emit('cat'); }, ++catFails > 3 ? 30000 : 3000); });
}
function needAcct() {
	if (atlas?.acct() || acctLoading || !ask) return;
	acctLoading = Promise.resolve(atlas?.loadAcct?.()).then(() => { acctFails = 0; emit('acct'); setTimeout(() => { acctLoading = null; }, 30000); },
		() => { setTimeout(() => { acctLoading = null; emit('acct'); }, ++acctFails > 3 ? 30000 : 3000); });
}

const WorldData = {
	setTransport(fn) { ask = fn; },
	request,
	/** AtlasWindow: { cat(), acct(), loadCat(), loadAcct(), detail(map) (Promise), actions: { open, go, route, toggleFav, setTarget, findMob } }. */
	setAtlas(provider) { atlas = provider; },
	onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
	emit,

	/** Catálogo do Atlas: { lv, maps, byId: Map, mobs: Map(id -> {name, lv, race, ele, eleLv, size, mvp}), mobMaps: Map(mob -> [mapa]) } ou null. */
	cat() { const c = atlas?.cat() || null; if (!c) needCat(); return c; },
	/** Conta: { titles: Map(mapa -> {t, n}), favs: Map(mapa -> {s, g, o, tg}), groups: [{id, n, c}], recent } ou null. */
	acct() { const a = atlas?.acct() || null; if (!a) needAcct(); return a; },
	mapInfo(id) { return this.cat()?.byId.get(id) || null; },
	mobInfo(id) { return this.cat()?.mobs.get(Number(id)) || null; },
	title(map) { return atlas?.acct()?.titles.get(map)?.t || ''; },
	note(map) { return atlas?.acct()?.titles.get(map)?.n || ''; },
	fav(map) { return atlas?.acct()?.favs.get(map) || null; },
	group(map) {
		const a = atlas?.acct(), f = a?.favs.get(map);
		return f ? a.groups.find(g => g.id === f.g) || { id: 0, n: 'Sem grupo', c: '#8a93a6' } : null;
	},
	/** Mapas favoritos em que o monstro é alvo do Auto Caça. */
	targetsOf(mob) {
		const out = [];
		for (const [map, f] of atlas?.acct()?.favs || []) if ((f.tg || []).includes(Number(mob))) out.push(map);
		return out;
	},

	/** Ficha do mapa (@atlasui map): { mobs, drops, mvp, album, hist } ou null (pede se `want()`). */
	mapDetail(id, want, now = false) { return maps.get(id, want, now); },
	/** Ficha do mapa só se já foi lida (nunca pede): para listas com muitos mapas. */
	mapPeek(id) { return maps.peek(id); },
	/** Recarrega a ficha do mapa agora (botão ↻ do Filtro de Loot). */
	refreshMap(id) { maps.refresh(id); },
	/** A ficha do mapa está sendo pedida agora? */
	mapLoading(id) { return maps.loading(id); },
	/** Ficha do monstro (@bestui get): { hp, atk, def, mdef, hit, flee, exp, job, mexp, range, speed, aggro, drops, mvp, extra, maps } ou null. */
	mobDetail(id, want, now = false) { return mobs.get(Number(id), want, now); },
	/** Rank no Bestiário: { rank, kills, next } (next 0 = máximo) ou null. */
	rank(id, mvp = false) {
		const r = ranks.get('all', () => true, true);
		if (!r) return null;
		const kills = r.kills.get(Number(id)) || 0, steps = mvp ? r.m : r.c;
		const rank = steps.filter(n => kills >= n).length;
		return { rank, kills, next: steps[rank] || 0 };
	},
	/** Ranks ainda chegando (para o tooltip mostrar o lugar deles). */
	ranksLoading() { return !!ask && !ranks.peek('all') && !ranks.failedRecently('all'); },
	/** O Bestiário avisa quando um rank muda: relê na próxima vez. */
	resetRanks() { ranks.clear(); },

	/** Personagem: { lv, hit, flee, map }. HIT/FLEE vêm da janela Atributos (0 se ainda não chegou). */
	me() {
		const stats = UIManager.components?.AtributosWindow;
		const stat = key => Number(stats?.stat?.(key)) || 0;
		return { lv: Number(Session.Entity?.clevel) || atlas?.cat()?.lv || 0, hit: stat('hit'), flee: stat('flee'), map: String(MapRenderer.currentMap || '').replace(/\.gat$/i, '') };
	},
	/**
	 * MVP vivo/morto (as Caçadas registram): fn(mob, mapa?) -> [{ map, alive, soon, text }] ou null (sem notícia).
	 * Quem registra avisa com WorldData.emit('mvp') quando o estado muda.
	 */
	setMvpState(fn) { mvpFn = fn; emit('mvp'); },
	/** [] = sem spawn controlado; null = ainda lendo; undefined = ninguém informa. */
	mvpState(mob, map) { try { return mvpFn ? mvpFn(Number(mob), map) : undefined; } catch (_e) { return undefined; } },
	/** Ações do Atlas (rodapé do tooltip fixado). */
	get actions() { return atlas?.actions || null; },
};

// Drops editados no jogo (#942): as fichas guardadas têm a lista antiga
if (typeof window !== 'undefined') window.addEventListener('ro-drops', () => { mobs.clear(); maps.clear(); });

export default WorldData;
