/**
 * UI/Components/Tooltips/MapTooltip.js — tooltip de mapa do jogo todo (#375, épico 25). Mesma base do MobTooltip.
 *
 *   import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
 *   MapTooltip.delegate(root, '[data-map]', el => el.dataset.map, { foot: ['Clique: ficha no Atlas'] });
 *   opts.label: nome a mostrar (balão de dungeon no mapa-múndi); opts.marks: [{ map, label, color }] (marcados na região).
 *
 * Dados: catálogo do Atlas (nível, raça, elemento, monstros), ficha @atlasui map (drops por 100 abates, Álbum,
 * agressivos, histórico) e conta (título, nota, favorito). Dentro: monstro = [data-tip-mob], item = [data-tip-item].
 */
import { actions, createTip, footer, section, sk } from 'UI/Components/Tooltips/HoverCard.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';
import { itemName, albumOf } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import MobTooltip, { ABOVE, BELOW, RANKS, el, fmt, mapDisplay, mapLabel, mapPic, mobLabel, mobSprite, rankChip, weakChips } from 'UI/Components/Tooltips/MobTooltip.js';
import { RACES, ELEMENTS, itemIconImg } from 'UI/Components/CacadasWindow/CacadasShared.js';

const KINDS = [['Cidade', 'k0'], ['Campo', 'k1'], ['Dungeon', 'k2'], ['Outro', '']];
const FLAGS = [[1, 'sem Asa de Mosca'], [2, 'sem memo'], [4, 'PvP'], [8, 'GvG'], [16, 'sem Galho'], [32, 'sem salvar'], [64, 'não sai por teleporte']];
const plain = id => ({ ITID: Number(id), IsIdentified: 1 });
const sell = id => (ItemMeta.known(plain(id)) ? ItemMeta.sellPrice(plain(id)) : 0);
const num = (n, d = 1) => (n > 0 && n < 0.01 ? '<0,01' : (n >= 10 ? Math.round(n) : n).toLocaleString('pt-BR', { maximumFractionDigits: n >= 10 ? 0 : n < 1 ? 2 : d }));
const ago = s => (s < 3600 ? `há ${Math.max(1, Math.round(s / 60))} min` : s < 86400 ? `há ${Math.round(s / 3600)} h` : s < 172800 ? 'ontem' : `há ${Math.round(s / 86400)} dias`);

const MapTooltip = createTip('map', { selector: '[data-tip-map]', idOf: n => n.dataset.tipMap });
const want = id => () => MapTooltip.showing(id);
const info = id => WorldData.mapInfo(id);
const detail = id => WorldData.mapDetail(id, want(id));
/** Para quem é a conta de nível: opts.me = { lv, nome } (quem vai na missão, #1564) ou você. */
const quem = ctx => ctx?.opts?.me || WorldData.me();

MapTooltip.addSection({ id: 'head', order: 0, label: 'Cabeçalho', provider: 'base', render(id, ctx) {
	const h = el('div', 'h'), n = el('div', 'n'), title = WorldData.title(id), label = ctx.opts.label;
	if (title) n.append(el('em', '', title));
	n.append(el('b', '', label || mapDisplay(id)), el('div', 'l2', label && label !== mapDisplay(id) ? `${mapDisplay(id)} · ${id}` : id));
	h.append(mapPic(id), n);
	return h;
} });
MapTooltip.addSection({ id: 'chips', order: 1, label: 'Etiquetas', provider: 'vários' });
MapTooltip.addChip({ id: 'kind', order: 10, label: 'Tipo', provider: 'base', render(id) {
	const m = info(id);
	if (!m) return null;
	const k = KINDS[m.kind] || KINDS[3];
	return [[k[0], k[1]]];
} });
MapTooltip.addChip({ id: 'here', order: 20, label: 'Você está aqui', provider: 'base', render: id => (id === WorldData.me().map ? [['você está aqui', 'here']] : null) });
MapTooltip.addChip({ id: 'fav', order: 30, label: 'Favorito', provider: 'Atlas', render(id) {
	const g = WorldData.group(id);
	return g ? [[`★ ${g.n}`, '', g.c]] : null;
} });
MapTooltip.addChip({ id: 'flags', order: 40, label: 'Restrições', provider: 'base (mapflags)', render(id) {
	const m = info(id);
	if (!m) return null;
	return [...(m.warp ? [] : [['sem teleporte', 'no']]), ...FLAGS.filter(([bit]) => m.flags & bit).map(([, t]) => [t, 'no'])];
} });
MapTooltip.addChip({ id: 'mvp', order: 50, label: 'MVP', provider: 'base', render(id) {
	const m = info(id);
	return m?.mvp ? [[m.mvp > 1 ? `MVP ×${m.mvp}` : 'MVP', 'mvp']] : null;
} });
MapTooltip.addChip({ id: 'level', order: 60, label: 'Nível perto do seu', provider: 'base', render(id, ctx) {
	const m = info(id), me = quem(ctx);
	if (!m?.tot || !m.lvAvg || !me.lv) return null;
	return m.lvAvg > me.lv + ABOVE ? [[`perigoso: +${m.lvAvg - me.lv} níveis`, 'no']] : m.lvAvg < me.lv - BELOW ? [['fácil demais: EXP baixa', '']] : [[me.nome ? 'perto do nível dele' : 'perto do seu nível', 'here']];
} });
MapTooltip.addSection({ id: 'marks', order: 10, label: 'Marcados na região (mapa-múndi)', provider: 'AtlasMundo', render(id, ctx) {
	const list = ctx.opts.marks;
	if (!list || list.length < 2) return null;
	const s = section('Marcados nesta região', `${list.length} mapas`);
	for (const mk of list) {
		const r = el('div', 'row'), d = el('span', 'dot');
		d.style.background = mk.color || '#c9c9c9';
		r.dataset.tipMap = mk.map;
		r.append(d, el('span', 't', mk.label || mapLabel(mk.map)), el('span', 'm', mk.map));
		if (mk.map === id) r.style.background = 'var(--ui-tile-h)';
		s.append(r);
	}
	return s;
} });
/** Agressivos: % dos monstros comuns do mapa (pela ficha @atlasui map). */
function aggroPct(m, d) {
	if (!d?.mobs || !m?.tot) return null;
	const n = d.mobs.filter(r => r[6] && r[5] !== 2).reduce((sum, r) => sum + r[1], 0);
	return Math.round(n / Math.max(1, m.tot) * 100);
}
MapTooltip.addSection({ id: 'mobs', order: 20, label: 'Monstros', provider: 'Atlas (catálogo)', render(id, ctx) {
	const m = info(id), d = detail(id);
	if (!m) {
		const s = section('Monstros');
		if (WorldData.cat()) s.append(el('div', 'more', ctx.opts.lv || 'Mapa fora do catálogo.'));
		else { const g = el('div', 'grid'); for (const l of ['Nível', 'Raça', 'Elemento', 'EXP por HP']) { const b = el('b'); b.append(sk('70%')); g.append(el('span', '', l), b); } s.append(g); }
		return s;
	}
	if (!m.tot && !m.mobs.length) { const s = section('Monstros'); s.append(el('div', 'more', m.kind === 0 ? 'Cidade: sem monstros.' : 'Sem monstros.')); return s; }
	const s = section('Monstros', `${fmt(m.tot)} · ${m.mobs.length} tipos`), g = el('div', 'grid');
	const agr = aggroPct(m, d);
	g.append(el('span', '', 'Nível'), el('b', '', m.lvMin === m.lvMax ? String(m.lvAvg) : `${m.lvAvg} (${m.lvMin}–${m.lvMax})`),
		el('span', '', 'Raça'), el('b', '', m.race != null ? `${RACES[m.race] || '—'}${m.racePct ? ` ${m.racePct}%` : ''}` : '—'),
		el('span', '', 'Elemento'), el('b', '', m.ele != null ? `${ELEMENTS[m.ele] || '—'} ${m.eleLv || ''}${m.elePct ? ` · ${m.elePct}%` : ''}` : '—'),
		el('span', '', 'EXP por HP'), el('b', '', m.expHp ? m.expHp.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '—'));
	if (agr != null) g.append(el('span', '', 'Agressivos'), el('b', agr > 50 ? 'warn' : '', `${agr}%`));
	else if (!d) { const b = el('b'); b.append(sk(30)); g.append(el('span', '', 'Agressivos'), b); }
	s.append(g);
	if (m.ele != null) {
		const w = weakChips(m.ele, m.eleLv, 3);
		if (w.length) { const b = el('div'); b.style.marginTop = '3px'; b.append(el('span', 'more', 'Bata com '), ...w); s.append(b); }
	}
	const rows = new Map((d?.mobs || []).map(r => [r[0], r]));
	const tg = new Set(WorldData.fav(id)?.tg || []);
	const list = m.mobs.slice().sort((a, b) => (!!WorldData.mobInfo(b[0])?.mvp - !!WorldData.mobInfo(a[0])?.mvp) || b[1] - a[1]);
	for (const [mob, qty] of ctx.full ? list : list.slice(0, 3)) {
		const x = WorldData.mobInfo(mob), r = el('div', 'row'), t = el('span', 't', mobLabel(mob)), row = rows.get(mob);
		r.dataset.tipMob = mob;
		if (x?.mvp) t.append(el('span', 'badge mvp', 'MVP'));
		if (tg.has(mob)) t.append(el('span', 'miss', 'alvo'));
		r.append(mobSprite(mob, 22, 'ic'), t);
		if (x) r.append(el('span', 'm', `Nv ${x.lv}`));
		const rank = row ? row[7] : WorldData.rank(mob, !!x?.mvp)?.rank;
		if (rank != null) r.append(rankChip(rank));
		else if (!row && WorldData.ranksLoading()) r.append(sk(16, 'rk'));
		r.append(el('span', 'r', `×${qty}`));
		s.append(r);
	}
	if (!ctx.full && list.length > 3) s.append(el('div', 'more', `+${list.length - 3} tipos (Shift mostra tudo)`));
	return s;
} });
MapTooltip.addSection({ id: 'you', order: 30, label: 'Para você (no Shift)', provider: 'base', render(id, ctx) {
	const m = info(id), me = quem(ctx);
	if (!ctx.full || !m?.tot || !me.lv) return null;
	const s = section(me.nome ? `Para ${me.nome}` : 'Para você', `Nv ${me.lv}`), g = el('div', 'you');
	const fit = m.lvAvg > me.lv + ABOVE ? ['bad', `perigoso: média ${m.lvAvg - me.lv} níveis acima`] : m.lvAvg < me.lv - BELOW ? ['warn', 'fácil demais: EXP baixa'] : ['ok', me.nome ? 'perto do nível dele' : 'perto do seu nível'];
	g.append(el('span', '', 'Nível dos monstros'), el('b', fit[0], fit[1]));
	s.append(g);
	return s;
} });
MapTooltip.addSection({ id: 'drops', order: 40, label: 'Destaques de drop', provider: 'Atlas (map) + Álbum', render(id, ctx) {
	const m = info(id);
	if (!m?.tot) return null;
	const d = detail(id);
	if (!d) {
		const s = section('Destaques de drop', 'por 100 abates'), box = el('div', 'icons');
		const types = m.mobs.filter(([mob]) => !WorldData.mobInfo(mob)?.mvp).length;
		for (let i = 0; i < Math.min(30, types + (ctx.full ? 12 : 6)); i++) box.append(el('div', 'sk'));
		s.append(box);
		if (ctx.full) { const t = el('div', 'more'); t.append(sk('90%')); s.append(t); }
		return s;
	}
	const album = new Map((d.album || []).map(([card, have, need]) => [card, { have, need }]));
	const all = (d.drops || []).map(([it, per, , type]) => ({ it, per: per / 1000, card: type === 6 }));
	const cards = all.filter(x => x.card).sort((a, b) => b.per - a.per);
	const value = all.filter(x => !x.card).sort((a, b) => b.per * sell(b.it) - a.per * sell(a.it));
	const missing = cards.filter(x => { const a = album.get(x.it) || albumOf(x.it); return a && !(a.done || a.have >= a.need); }).length;
	const s = section('Destaques de drop', `por 100 abates · ${cards.length} ${cards.length === 1 ? 'carta' : 'cartas'}${missing ? `, faltam ${missing} no Álbum` : ''}`), box = el('div', 'icons');
	for (const x of [...cards, ...value.slice(0, ctx.full ? 12 : 6)]) {
		const a = x.card ? album.get(x.it) || albumOf(x.it) : null, c = el('div', x.card ? 'card' : '');
		c.dataset.tipItem = x.it;
		c.title = itemName(x.it) || '';
		if (a) { const done = a.done || a.have >= a.need; c.append(el('i', done ? 'ok' : '', done ? '✓' : `${a.have}/${a.need}`)); }
		c.append(itemIconImg(x.it, ''), el('small', '', num(x.per)));
		box.append(c);
	}
	if (!box.childElementCount) return null;
	s.append(box);
	if (ctx.full) s.append(el('div', 'more', 'Número: quantos caem a cada 100 abates no mapa, com seus bônus. Borda roxa: carta; etiqueta: cópias no Álbum ou ✓ completa.'));
	return s;
} });
MapTooltip.addSection({ id: 'history', order: 80, label: 'Seu histórico', provider: 'Atlas (Observatório)', render(id) {
	const h = detail(id)?.hist;
	if (!h || !h.min) return null;
	const s = section('Seu histórico aqui', h.last != null ? `última vez ${ago(h.last)}` : ''), g = el('div', 'grid'), hrs = h.min / 60;
	g.append(el('span', '', 'Tempo'), el('b', '', h.min >= 60 ? `${Math.floor(h.min / 60)} h ${h.min % 60} min` : `${h.min} min`), el('span', '', 'Abates'), el('b', '', fmt(h.kills)),
		el('span', '', 'EXP/h'), el('b', '', fmt(Math.round(h.exp / Math.max(hrs, 1 / 60)))), el('span', '', 'Loot/h'), el('b', '', `${fmt(Math.round(h.loot / Math.max(hrs, 1 / 60)))} z`));
	s.append(g);
	return s;
} });
MapTooltip.addSection({ id: 'mvp', order: 34, label: 'MVP vivo/morto', provider: 'base + Caçadas', render(id) {
	const m = info(id);
	if (!m?.mvp) return null;
	const mvps = m.mobs.map(([mob]) => mob).filter(mob => WorldData.mobInfo(mob)?.mvp);
	if (!mvps.length) return null;
	const s = section('MVP');
	for (const mob of mvps) {
		const st = WorldData.mvpState(mob, id)?.find(r => r.map === id), line = el('div', 'mvpst'), dot = el('span', 'dot'), name = el('span', '', mobLabel(mob));
		dot.style.background = !st ? '#666' : st.alive ? '#5fe07a' : st.soon ? '#ffd56a' : '#ffb34d';
		line.dataset.tipMob = mob;
		line.append(dot, name, el('span', 'more', st ? `· ${st.text}` : ''));
		s.append(line);
	}
	return s;
} });
MapTooltip.addSection({ id: 'note', order: 36, label: 'Sua nota', provider: 'Atlas', render(id) {
	const n = WorldData.note(id);
	if (!n) return null;
	const s = el('div', 's');
	s.append(el('div', 'note', n.length > 240 ? `${n.slice(0, 240)}…` : n));
	return s;
} });
MapTooltip.addSection({ id: 'foot', order: 99, label: 'Rodapé (atalhos e ações)', provider: 'base', render(id, ctx) {
	if (ctx.pinned) {
		const a = WorldData.actions, m = info(id), here = id === WorldData.me().map, fav = !!WorldData.fav(id);
		return actions([
			['Abrir no Atlas', () => { a?.open?.(id); return false; }, !a?.open],
			['Teleportar', () => a.go(id), !a?.go || here || (m && !m.warp), here ? 'Você já está aqui.' : m && !m.warp ? 'Sem teleporte direto: use Rota.' : ''],
			['Rota', () => { a?.route?.(id); return false; }, !a?.route],
			[fav ? '★ Tirar dos favoritos' : '☆ Favoritar', () => a.toggleFav(id), !a?.toggleFav],
		]);
	}
	return footer('map', ctx.opts.foot || []);
} });

WorldData.onChange((what, key) => {
	if (what === 'map' || what === 'mappic') MapTooltip.redraw(key);
	else if (what === 'cat' || what === 'acct' || what === 'ranks' || what === 'mvp' || what === 'sprite') MapTooltip.redraw();
});

// ---------------------------------------------------------------- nomes no texto (chat, #394)
// Avisos do sistema citam monstro e mapa ("Baphomet nasceu em prt_maze03"). Com o catálogo do Atlas, acha os nomes
// (monstros que nascem em mapa, id de mapa e nome de mapa que não se repete) e o chat os marca com data-tip-chat-*.
let names = null;   // { cat, re, entries: Map(texto minúsculo -> [tipo, id]) }
function buildNames(cat) {
	const entries = new Map(), clash = new Set();
	// mesmo nome em vários monstros (versões de evento/instância): fica o que nasce em mais mapas; monstro x mapa: nenhum
	const spread = id => cat.mobMaps.get(id)?.length || 0;
	const add = (text, kind, id) => {
		const k = String(text || '').trim().toLowerCase();
		if (k.length < 4) return;
		const had = entries.get(k);
		if (!had || (had[0] === kind && had[1] === id)) { entries.set(k, [kind, id]); return; }
		if (had[0] !== kind || kind === 'map') { clash.add(k); return; }
		if (spread(id) > spread(had[1]) || (spread(id) === spread(had[1]) && id < had[1])) entries.set(k, [kind, id]);
	};
	for (const [id, m] of cat.mobs) { add(mobLabel(id), 'mob', id); add(m.name, 'mob', id); }
	for (const m of cat.maps) { add(m.id, 'map', m.id); if (m.kind !== 3) add(mapDisplay(m.id), 'map', m.id); }
	for (const k of clash) entries.delete(k);
	const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const keys = [...entries.keys()].sort((x, y) => y.length - x.length).map(esc);
	return { cat, entries, re: keys.length ? new RegExp(`(?<![\\p{L}\\p{N}_])(${keys.join('|')})(?![\\p{L}\\p{N}_])`, 'giu') : null };
}
/** Texto -> [[pedaço, 'mob'|'map'|'', id]] ou null (nada a marcar, ou catálogo ainda chegando). */
export function linkify(text) {
	const cat = WorldData.cat();
	if (!cat || !text) return null;
	if (names?.cat !== cat) names = buildNames(cat);
	if (!names.re) return null;
	const out = [];
	let last = 0, hit = false;
	names.re.lastIndex = 0;
	for (let m = names.re.exec(text); m; m = names.re.exec(text)) {
		const found = names.entries.get(m[1].toLowerCase());
		if (!found) continue;
		if (m.index > last) out.push([text.slice(last, m.index), '', null]);
		out.push([m[1], found[0], found[1]]);
		last = m.index + m[1].length;
		hit = true;
	}
	if (!hit) return null;
	if (last < text.length) out.push([text.slice(last), '', null]);
	return out;
}
// O chat (sem import, por causa do ciclo ChatBox <-> janelas) usa pelo globalThis; o mouse é ligado aqui, no document.
globalThis.__worldTips = { linkify };
MobTooltip.delegate(document, '[data-tip-chat-mob]', n => Number(n.dataset.tipChatMob));
MapTooltip.delegate(document, '[data-tip-chat-map]', n => n.dataset.tipChatMap);

export default MapTooltip;
