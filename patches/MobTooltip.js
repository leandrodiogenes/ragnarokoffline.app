/**
 * UI/Components/Tooltips/MobTooltip.js — tooltip de monstro do jogo todo (#371, épico 25).
 *
 *   import MobTooltip from 'UI/Components/Tooltips/MobTooltip.js';
 *   MobTooltip.delegate(root, 'tr[data-mob]', el => +el.dataset.mob, { foot: ['Clique: marcar como alvo'] });
 *   MobTooltip.attach(canvas, 1039);
 *   MobTooltip.addSection({ id: 'mvp', order: 60, label: 'MVP vivo/morto', provider: 'Caçadas', render(id, ctx) { ... } });
 *   MobTooltip.addChip({ id: 'fav', label: 'MVP favorito', provider: 'Caçadas', render: id => [['★ MVP favorito', 'hunt']] });
 *
 * Compacto por padrão; Shift (ou "Sempre completo" no Esc → Tooltips) mostra tudo. Dados: WorldData
 * (catálogo do Atlas, @bestui get, ranks do Bestiário, HIT/FLEE do personagem). Visual e regras: HoverCard.
 * Dentro do tooltip, mapa = [data-tip-map], item = [data-tip-item] (abrem o tooltip deles quando fixado).
 */
import DB from 'DB/DBManager.js';
import UIManager from 'UI/UIManager.js';
import HoverCard, { actions, createTip, footer, section, sk, skGrid, skRows } from 'UI/Components/Tooltips/HoverCard.js';
import TooltipPrefs from 'UI/Components/Tooltips/TooltipPrefs.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';
import ItemTooltip, { itemName, albumOf } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import DropChance from 'UI/Components/DropChance/DropChance.js';
import { bounds, drawMob, loadMob } from 'UI/Components/BestiarioWindow/MobSprite.js';
import { rankColors } from 'Renderer/Entity/MobRank.js';
import { RACES, ELEMENTS, SIZES, elementWeak, itemIconImg, mapImage, mobName } from 'UI/Components/CacadasWindow/CacadasShared.js';

export const RANKS = ['—', 'C', 'B', 'A', 'S'];
export const ELE_C = ['#c9c9c9', '#6fb2f0', '#c9a36a', '#ff7b54', '#a6df73', '#c08ae6', '#f6e68e', '#a596d6', '#d8cbf2', '#a3b37c'];
export const BELOW = 15, ABOVE = 10;   // "perto do meu nível", como o Atlas
export const fmt = n => Number(n || 0).toLocaleString('pt-BR');
export const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
export const mapLabel = map => WorldData.title(map) || DB.getMapName(`${map}.rsw`, '') || map;
export const mapDisplay = map => DB.getMapName(`${map}.rsw`, '') || map;
export function mobLabel(id) {
	const own = mobName(id);
	return own.startsWith('Monstro #') ? WorldData.mobInfo(id)?.name || own : own;
}

// ---------------------------------------------------------------- figuras (redesenho síncrono: guarda o que já carregou)
const mobSprites = new Map();   // id -> mob | null | 'loading'
/** Sprite parado do monstro num canvas (size = lado em px na tela). */
export function mobSprite(id, size, cls = '') {
	const canvas = el('canvas', cls);
	canvas.width = canvas.height = size * 2;
	canvas.style.width = canvas.style.height = `${size}px`;
	const paint = mob => { if (mob) drawMob(canvas, mob, { box: bounds(mob, 0), time: 0 }); };
	const hit = mobSprites.get(id);
	if (hit && hit !== 'loading') paint(hit);
	else if (!hit) {
		mobSprites.set(id, 'loading');
		loadMob(id).then(mob => { mobSprites.set(id, mob || null); if (mob) WorldData.emit('sprite', id); }).catch(() => mobSprites.set(id, null));
	}
	return canvas;
}
const mapPics = new Map();   // mapa -> url | null | 'loading'
/** Minimapa (img) com cache: o redesenho não pisca. */
export function mapPic(map, cls = 'pic map') {
	const box = el('div', cls), img = el('img');
	img.alt = '';
	box.append(img);
	const hit = mapPics.get(map);
	if (hit && hit !== 'loading') img.src = hit;
	else if (hit === null) box.classList.add('none');
	else if (!hit) {
		mapPics.set(map, 'loading');
		mapImage(map).then(url => { mapPics.set(map, url || null); WorldData.emit('mappic', map); }).catch(() => mapPics.set(map, null));
	}
	return box;
}
export function rankChip(rank) {
	const [back, text] = rankColors(rank);
	const s = el('span', 'rk', RANKS[rank] || '—');
	s.style.background = back; s.style.color = text;
	return s;
}
/** Chips de elemento que batem mais forte ("Bata com"). */
export function weakChips(ele, eleLv, max = 9) {
	const list = elementWeak(ele + 20 * Math.max(1, eleLv || 1)).sort((a, b) => b.pct - a.pct).slice(0, max);
	return list.map(w => { const i = ELEMENTS.indexOf(w.name), c = el('span', 'el', `${w.name} ${w.pct}%`); c.style.color = c.style.borderColor = globalThis.__uiTheme?.ink?.(ELE_C[i] || '#cccccc', { tip: true }) ?? (ELE_C[i] || '#ccc'); return c; });
}
const plain = id => ({ ITID: Number(id), IsIdentified: 1 });
const sell = id => (ItemMeta.known(plain(id)) ? ItemMeta.sellPrice(plain(id)) : 0);
const isCard = id => !!DB.getItemInfo(Number(id))?.illustResourcesName;
const speedText = ms => (ms < 100 ? 'muito rápido' : ms < 150 ? 'rápido' : ms <= 200 ? 'normal' : 'lento');

const MobTooltip = createTip('mob', { selector: '[data-tip-mob]', idOf: n => Number(n.dataset.tipMob) });
const want = id => () => MobTooltip.showing(id);
const detail = id => WorldData.mobDetail(id, want(id));
const info = id => WorldData.mobInfo(id);

// ---------------------------------------------------------------- seções base
MobTooltip.addSection({ id: 'head', order: 0, label: 'Cabeçalho', provider: 'base', render(id) {
	const m = info(id), d = detail(id);
	const h = el('div', 'h'), pic = el('div', 'pic'), n = el('div', 'n'), b = el('b', '', mobLabel(id));
	pic.append(mobSprite(id, 66));
	if (m?.mvp) b.append(el('span', 'badge mvp', 'MVP'));
	const l1 = el('div', 'l1', m ? `Nível ${m.lv} · ${RACES[m.race] || '?'} · ${SIZES[m.size] || '?'}` : null);
	if (!m) l1.append(sk(150));
	n.append(b, l1);
	n.append(el('div', 'l2', `#${id}${d ? (d.aggro ? ' · agressivo' : ' · passivo') : ''}`));
	h.append(pic, n);
	return h;
} });
MobTooltip.addSection({ id: 'chips', order: 1, label: 'Etiquetas', provider: 'vários' });
MobTooltip.addChip({ id: 'rank', order: 10, label: 'Rank do Bestiário', provider: 'Bestiário', render(id) {
	const r = WorldData.rank(id, !!info(id)?.mvp);
	if (!r) return WorldData.ranksLoading() ? [['', 'sk']] : null;
	return [[`Bestiário ${RANKS[r.rank]}${r.next ? ` · faltam ${fmt(r.next - r.kills)} p/ ${RANKS[r.rank + 1]}` : ' · máximo'}`, '', rankColors(r.rank)[1]]];
} });
MobTooltip.addChip({ id: 'level', order: 20, label: 'Nível perto do seu', provider: 'base', render(id) {
	const m = info(id), me = WorldData.me();
	if (!m || !me.lv) return null;
	const d = m.lv - me.lv;
	return d > ABOVE ? [[`perigoso: +${d} níveis`, 'no']] : d < -BELOW ? [[`fácil demais: ${d} níveis`, '']] : null;
} });
MobTooltip.addChip({ id: 'target', order: 40, label: 'Alvo do Auto Caça', provider: 'Atlas', render(id) {
	return WorldData.targetsOf(id).slice(0, 3).map(map => [`Alvo do Auto Caça em ${mapLabel(map)}`, 'tg']);
} });
MobTooltip.addSection({ id: 'stats', order: 10, label: 'Atributos', provider: 'Bestiário (get)', render(id, ctx) {
	const m = info(id), d = detail(id), s = section('Atributos'), g = el('div', 'grid');
	if (!d) {
		const labels = ['HP', 'Elemento', 'EXP base', 'EXP classe', 'ATK', 'MATK', 'DEF', 'MDEF'];
		if (ctx.full) labels.push('Alcance', 'Velocidade', 'HIT', 'FLEE', ...(m?.mvp ? ['EXP de MVP'] : []));
		s.append(skGrid(labels));
		return s;
	}
	const rows = [['HP', fmt(d.hp)], ['Elemento', m ? `${ELEMENTS[m.ele] || '?'} ${m.eleLv}` : '—'], ['EXP base', fmt(d.exp)], ['EXP classe', fmt(d.job)],
		['ATK', `${fmt(d.atk?.[0])}–${fmt(d.atk?.[1])}`]];
	if (d.matk) rows.push(['MATK', Array.isArray(d.matk) ? `${fmt(d.matk[0])}–${fmt(d.matk[1])}` : fmt(d.matk)]);   // servidor novo (#371)
	rows.push(['DEF', fmt(d.def)], ['MDEF', fmt(d.mdef)]);
	if (ctx.full) rows.push(['Alcance', String(d.range)], ['Velocidade', `${speedText(d.speed)} (${d.speed})`], ['HIT', fmt(d.hit)], ['FLEE', fmt(d.flee)], ...(d.mexp ? [['EXP de MVP', fmt(d.mexp)]] : []));
	for (const [k, v] of rows) g.append(el('span', '', k), el('b', '', v));
	s.append(g);
	return s;
} });
MobTooltip.addSection({ id: 'you', order: 20, label: 'Para você (acerto e esquiva)', provider: 'base + Atributos', render(id) {
	const d = detail(id), me = WorldData.me();
	if (!me.hit) return null;
	if (!d) {
		const s = section('Para você', `HIT ${fmt(me.hit)} · FLEE ${fmt(me.flee)}`), g = el('div', 'you');
		for (const label of ['Acerto: ', 'Esquiva: ']) { const a = el('span', '', label), b = el('b'); a.append(sk(28)); b.append(sk(110)); g.append(a, b); }
		s.append(g);
		return s;
	}
	// renewal: acerto = 80 + seu HIT − FLEE dele (5% a 100%); esquiva = 100 − (80 + HIT dele − seu FLEE) (até 95%)
	const hitPct = Math.max(5, Math.min(100, 80 + me.hit - d.flee)), dodge = Math.max(0, Math.min(95, 100 - (80 + d.hit - me.flee)));
	const s = section('Para você', `HIT ${fmt(me.hit)} · FLEE ${fmt(me.flee)}`), g = el('div', 'you');
	const cls = (v, good, mid) => (v >= good ? 'ok' : v >= mid ? 'warn' : 'bad');
	g.append(el('span', '', `Acerto: ${hitPct}%`), el('b', cls(hitPct, 100, 85), hitPct >= 100 ? 'sempre acerta' : `HIT ${fmt(d.flee + 20)} para 100%`));
	g.append(el('span', '', `Esquiva: ${dodge}%`), el('b', cls(dodge, 90, 50), dodge >= 95 ? 'esquiva quase tudo' : `FLEE ${fmt(d.hit + 75)} para 95%`));
	s.append(g);
	return s;
} });
MobTooltip.addSection({ id: 'weak', order: 30, label: 'Fraquezas', provider: 'base', render(id) {
	const m = info(id);
	if (!m) return null;
	const s = el('div', 's'), box = el('div'), chips = weakChips(m.ele, m.eleLv);
	box.append(el('span', 'shi', 'Bata com '));
	if (!chips.length) box.append(el('span', 'more', 'sem fraqueza elemental.'));
	box.append(...chips);
	s.append(box);
	return s;
} });
MobTooltip.addSection({ id: 'rank', order: 40, label: 'Barra do rank (no Shift)', provider: 'Bestiário', render(id, ctx) {
	if (!ctx.full) return null;
	const r = WorldData.rank(id, !!info(id)?.mvp);
	if (!r) {
		if (!WorldData.ranksLoading()) return null;
		const s = section('Bestiário'), line = el('div', 'row'), bar = el('div', 'bar');
		line.append(sk('70%'));
		s.append(line, bar);
		return s;
	}
	const s = section('Bestiário', `${fmt(r.kills)} abates`), line = el('div', 'row'), t = el('span', 't');
	t.append(rankChip(r.rank), ` ${r.next ? `faltam ${fmt(r.next - r.kills)} para o rank ${RANKS[r.rank + 1]}` : 'rank máximo'}`);
	line.append(t);
	s.append(line);
	if (r.next) { const b = el('div', 'bar'), i = el('i'); i.style.width = `${Math.min(100, Math.round(r.kills / r.next * 100))}%`; b.append(i); s.append(b); }
	return s;
} });
MobTooltip.addSection({ id: 'mvp', order: 50, label: 'MVP vivo/morto', provider: 'Caçadas', render(id) {
	if (!info(id)?.mvp) return null;
	const rows = WorldData.mvpState(id);
	if (rows === undefined) return null;   // ninguém informa MVP
	const s = section('MVP');
	if (rows === null) { const line = el('div', 'mvpst'); line.append(sk(8, 'dot'), sk('55%')); s.append(line); return s; }
	if (!rows.length) { s.append(el('div', 'more', 'Respawn não controlado pelo servidor.')); return s; }
	for (const r of rows.slice(0, 4)) {
		const line = el('div', 'mvpst'), dot = el('span', 'dot'), map = el('span', 'here', mapLabel(r.map));
		dot.style.background = r.alive ? '#5fe07a' : r.soon ? '#ffd56a' : '#ffb34d';
		map.dataset.tipMap = r.map;
		line.append(dot, el('span', '', `${r.text} ·`), map);
		s.append(line);
	}
	return s;
} });
MobTooltip.addSection({ id: 'drops', order: 60, label: 'Drops', provider: 'Bestiário (get) + Álbum', render(id, ctx) {
	const d = detail(id);
	if (!d) {
		const s = section('Drops', 'com seus bônus');
		s.append(...skRows(5));
		for (const w of ['32%', '62%']) { const m = el('div', 'more'); m.append(sk(w)); s.append(m); }
		return s;
	}
	const list = (d.drops || []).map(([it, rate, , mine = rate]) => ({ it, rate, mine, card: isCard(it) }));
	if (!list.length) return null;
	list.sort((a, b) => b.card - a.card || b.mine - a.mine);
	const shown = ctx.full ? list : list.slice(0, 5);
	const s = section('Drops', `com seus bônus · ${list.length} ${list.length === 1 ? 'item' : 'itens'}`);
	for (const x of shown) {
		const r = el('div', `row${x.card ? ' card' : ''}`), t = el('span', 't', itemName(x.it) || `Item #${x.it}`);
		r.dataset.tipItem = x.it;
		if (x.card) {
			const a = albumOf(x.it);
			if (a) t.append(el('span', `miss${a.done ? ' done' : ''}`, a.done ? 'Álbum ✓' : `Álbum ${a.have}/${a.need}`));
		}
		r.append(itemIconImg(x.it, 'ic'), t);
		if (ctx.full && sell(x.it)) r.append(el('span', 'm', `${fmt(sell(x.it))} z`));
		r.append(el('span', 'r', DropChance.percent(x.mine, 'm')));
		s.append(r);
	}
	if (list.length > shown.length) s.append(el('div', 'more', `+${list.length - shown.length} itens (Shift mostra tudo)`));
	if (ctx.full && d.mvp?.length) {
		s.append(el('div', 'sh', 'Prêmio de MVP'));
		for (const [it, rate, , mine = rate] of d.mvp) {
			const r = el('div', 'row');
			r.dataset.tipItem = it;
			r.append(itemIconImg(it, 'ic'), el('span', 't', itemName(it) || `Item #${it}`), el('span', 'r', DropChance.percent(mine, 'm')));
			s.append(r);
		}
	}
	const loot = list.reduce((sum, x) => sum + Math.min(1, x.mine / 100000) * sell(x.it), 0);
	if (loot) s.append(el('div', 'more', `Loot médio por abate ≈ ${fmt(Math.round(loot))} z (venda no NPC)`));
	return s;
} });
MobTooltip.addSection({ id: 'maps', order: 70, label: 'Onde nasce', provider: 'Atlas (catálogo)', render(id, ctx) {
	const d = detail(id), cat = WorldData.cat(), me = WorldData.me();
	// a ficha do Bestiário traz a quantidade; sem ela, o catálogo do Atlas
	let list = cat ? (cat.mobMaps.get(Number(id)) || []).map(map => [map, cat.byId.get(map)?.mobs.find(x => x[0] === Number(id))?.[1] || 0])
		: d?.maps?.map(([map, qty]) => [map, qty]) || [];
	list = list.filter(([map]) => !/^bossnia_/.test(map));
	list.sort((a, b) => (b[0] === me.map) - (a[0] === me.map) || !!WorldData.fav(b[0]) - !!WorldData.fav(a[0]) || b[1] - a[1]);
	const s = section('Onde nasce', `${list.length} ${list.length === 1 ? 'mapa' : 'mapas'}`);
	if (!list.length) { if (d || cat) s.append(el('div', 'more', 'Não nasce sozinho em mapa (instância ou script).')); else s.append(...skRows(3)); return s; }
	for (const [map, qty] of ctx.full ? list : list.slice(0, 3)) {
		const r = el('div', 'row'), t = el('span', 't', mapLabel(map));
		r.dataset.tipMap = map;
		if (map === me.map) t.prepend(el('span', 'here', '● '));
		else if (WorldData.fav(map)) t.prepend(el('span', 'star', '★ '));
		r.append(t, el('span', 'm', map));
		if (qty) r.append(el('span', 'r', `×${qty}`));
		s.append(r);
	}
	if (!ctx.full && list.length > 3) s.append(el('div', 'more', `+${list.length - 3} mapas`));
	return s;
} });
MobTooltip.addSection({ id: 'foot', order: 99, label: 'Rodapé (atalhos e ações)', provider: 'base', render(id, ctx) {
	if (ctx.pinned) {
		const here = WorldData.me().map, a = WorldData.actions;
		const spawnsHere = !!WorldData.mapInfo(here)?.mobs.some(x => x[0] === Number(id)), fav = WorldData.fav(here);
		const isTarget = !!fav?.tg?.includes(Number(id));
		return actions([
			['Ver no Bestiário', () => { UIManager.components.BestiarioWindow?.showMob?.(Number(id)); return false; }],
			['Mapas onde nasce', () => { a?.findMob?.(Number(id)); return false; }, !a?.findMob],
			[isTarget ? 'Tirar dos alvos' : 'Alvo do Auto Caça', () => a.setTarget(here, Number(id), !isTarget), !a?.setTarget || !spawnsHere || !fav,
				!spawnsHere ? 'Ele não nasce no mapa em que você está.' : !fav ? 'Favorite este mapa no Atlas para guardar alvos.' : `Alvo do Auto Caça em ${mapLabel(here)}`],
		]);
	}
	return footer('mob', ctx.opts.foot || []);
} });

WorldData.onChange((what, key) => {
	if (what === 'mob' || what === 'sprite') MobTooltip.redraw(key);
	else if (what === 'cat' || what === 'acct' || what === 'ranks' || what === 'mvp') MobTooltip.redraw();
});

export default MobTooltip;
export { HoverCard, ItemTooltip, TooltipPrefs, WorldData };
