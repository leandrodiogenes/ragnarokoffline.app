/**
 * Atlas (épico 22, #342, #343): marcas dos títulos e favoritos no mapa-múndi.
 * Cada marca é um balão ligado por uma linha ao quadro do mapa, como os balões de dungeon do mapa-múndi do jogo.
 * Usado pela aba Mapa-múndi do Atlas e pelo WorldMap nativo (worldDecorate, chamado pelo WorldMap.js).
 * Coordenadas na arte do mapa-múndi (1280 × 1024, igual em todos os mundos), em % para acompanhar o tamanho da janela.
 */
import DB from 'DB/DBManager.js';
import WORLDS from 'DB/Map/WorldMap.js';

export const BASE_W = 1280, BASE_H = 1024;
const fold = text => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
/** Prefixos de dungeon que não têm quadro próprio: o quadro do campo/cidade de onde se entra. */
const PARENT = [[/^c_tower|^alde_dun|^clock_/, 'aldebaran'], [/^gl_|^glast/, 'glast_01'], [/^dew_dun/, 'dewata'], [/^prt_maze/, 'prt_fild01'],
	[/^pay_dun/, 'pay_fild04'], [/^gef_dun|^gefenia/, 'geffen'], [/^moc_pryd|^in_sphinx/, 'moc_fild19'], [/^orcsdun/, 'gef_fild10'],
	[/^prt_sewb/, 'prontera'], [/^mjo_dun/, 'mjolnir_02'], [/^iz_dun|^izlu2dun/, 'izlu2dun'], [/^treasure/, 'alb2trea'], [/^anthell/, 'moc_fild04']];

/** O mundo de Midgard (o primeiro da lista do jogo). */
export function midgard() { return WORLDS.find(w => /^worldmap(\.\w+)?$/i.test(w.id)) || WORLDS[0]; }
const visible = s => s.width > 0 && s.height > 0;
/** Mundos do mapa-múndi do jogo com algum quadro (#355): Midgard, Midgard North, Dimension, Crack, Localizing... (worldviewdata). */
export function worlds() { return WORLDS.filter(w => w.maps?.some(visible)); }
export const worldById = id => worlds().find(w => w.id === id) || null;
const homes = new Map();
/** Mundo de um mapa: o que tem o quadro dele; senão Midgard (dungeons e campos de entrada); senão o primeiro que achar um quadro. */
export function worldOf(map) {
	if (!map) return null;
	const key = `${WORLDS.length}:${map}`;
	if (homes.has(key)) return homes.get(key);
	const list = worlds(), mid = midgard();
	let home = list.find(w => w.maps.some(s => s.id === map && (s.type || 0) === 0 && visible(s))) || null;
	if (!home && mid && regionOf(map, mid)) home = mid;
	if (!home) home = list.find(w => w !== mid && regionOf(map, w)) || null;
	homes.set(key, home);
	return home;
}

/** Quadro do mapa no mapa-múndi: o dele, o balão da dungeon com o mesmo nome, ou o do campo de entrada. */
export function regionOf(map, world = midgard()) {
	if (!world || !map) return null;
	const sections = world.maps.filter(visible);
	const own = sections.find(s => s.id === map && (s.type || 0) === 0);
	if (own) return own;
	const name = fold(DB.getMapName(`${map}.rsw`, ''));
	if (name) {
		const dungeon = sections.filter(s => s.type === 1 && fold(s.name) && name.startsWith(fold(s.name).replace(/\s+1$/, '')))
			.sort((a, b) => b.name.length - a.name.length)[0];
		if (dungeon) return dungeon;
	}
	for (const [re, parent] of PARENT) if (re.test(map)) { const s = sections.find(x => x.id === parent && (x.type || 0) === 0); if (s) return s; }
	const base = map.replace(/_?\d+_?$/, '');
	return base.length >= 3 ? sections.find(s => (s.type || 0) === 0 && s.id.startsWith(base)) || null : null;
}

/** Mapa que um quadro abre: o próprio; no balão de dungeon, o primeiro andar com o nome dele (de `known`). */
export function mapOfSection(section, known) {
	if ((section.type || 0) === 0) return section.id;
	const want = fold(section.name).replace(/\s+1$/, '');
	const hits = known.filter(id => fold(DB.getMapName(`${id}.rsw`, '')).startsWith(want)).sort();
	return hits[0] || section.id;
}

// ---------------------------------------------------------------- balões
const pct = (v, total) => `${(v / total * 100).toFixed(3)}%`;
/** Distância do centro até a borda de um retângulo w × h na direção `rad` (o mesmo cálculo das linhas do jogo). */
function radius(w, h, rad) {
	const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
	return w * s <= h * c ? w / (2 * (c || 1e-6)) : h / (2 * (s || 1e-6));
}
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Posições dos balões: cada marca procura, ao redor do quadro, um lugar que não cubra outro balão nem outro quadro marcado.
 * pins: [{ key, region, label, color }] -> [{ ...pin, box: {x,y,w,h}, line: [x1,y1,x2,y2] }]
 */
export function layout(pins) {
	const placed = [], rects = pins.map(p => ({ x: p.region.left, y: p.region.top, w: p.region.width, h: p.region.height }));
	const dirs = [-90, -45, -135, 0, 180, 45, 135, 90];
	for (const pin of pins) {
		const r = pin.region, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
		const w = Math.min(170, 14 + pin.label.length * 6.2), h = 17;
		let best = null;
		for (const dist of [34, 52, 74, 100]) {
			for (const deg of dirs) {
				const rad = deg * Math.PI / 180, reach = radius(r.width, r.height, rad) + dist;
				const bx = cx + Math.cos(rad) * reach - w / 2, by = cy + Math.sin(rad) * reach - h / 2;
				const box = { x: Math.max(2, Math.min(BASE_W - w - 2, bx)), y: Math.max(2, Math.min(BASE_H - h - 2, by)), w, h };
				if (placed.some(p => overlaps(p.box, box)) || rects.some(q => overlaps(q, box))) continue;
				best = box; break;
			}
			if (best) break;
		}
		if (!best) best = { x: Math.max(2, Math.min(BASE_W - w - 2, cx - w / 2)), y: Math.max(2, r.top - h - 30 - placed.length % 4 * 19), w, h };
		// Linha do meio do balão até a borda do quadro.
		const bx = best.x + w / 2, by = best.y + h / 2, rad = Math.atan2(by - cy, bx - cx);
		const sx = cx + Math.cos(rad) * radius(r.width, r.height, rad), sy = cy + Math.sin(rad) * radius(r.width, r.height, rad);
		const ex = bx - Math.cos(rad) * radius(w, h, rad), ey = by - Math.sin(rad) * radius(w, h, rad);
		placed.push({ ...pin, box: best, line: [sx, sy, ex, ey] });
	}
	return placed;
}

/** Desenha as marcas dentro de `host` (que cobre a arte inteira). `onPick(map)` no clique do balão.
 *  `ownTip`: quem desenha mostra a dica própria (#374); o balão leva `data-map` e fica sem o title do navegador. */
export function drawPins(host, pins, { onPick, current, ownTip = false } = {}) {
	host.querySelectorAll('.atlas-marks').forEach(n => n.remove());
	const layer = document.createElement('div');
	layer.className = 'atlas-marks';
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.setAttribute('viewBox', `0 0 ${BASE_W} ${BASE_H}`);
	svg.setAttribute('preserveAspectRatio', 'none');
	const done = new Set();
	for (const p of layout(pins)) {
		const r = p.region, key = `${r.left}_${r.top}_${r.width}`;
		if (!done.has(key)) {
			done.add(key);
			const rect = document.createElementNS(svg.namespaceURI, 'rect');
			for (const [k, v] of Object.entries({ x: r.left, y: r.top, width: r.width, height: r.height, rx: 2, fill: p.color, 'fill-opacity': 0.28, stroke: p.color, 'stroke-width': 1.5 })) rect.setAttribute(k, v);
			svg.append(rect);
		}
		const line = document.createElementNS(svg.namespaceURI, 'line');
		const [x1, y1, x2, y2] = p.line;
		for (const [k, v] of Object.entries({ x1, y1, x2, y2, stroke: p.color, 'stroke-width': 1.5 })) line.setAttribute(k, v);
		svg.append(line);
		const tag = document.createElement('button');
		tag.className = 'atlas-tag';
		tag.textContent = p.label;
		if (ownTip) tag.dataset.map = p.key; else tag.title = p.title || p.label;
		tag.style.cssText = `left:${pct(p.box.x, BASE_W)};top:${pct(p.box.y, BASE_H)};max-width:${pct(p.box.w, BASE_W)};background:${p.color}`;
		tag.addEventListener('mousedown', e => e.stopPropagation());
		tag.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); onPick?.(p.key); });
		layer.append(tag);
	}
	if (current) {
		const dot = document.createElement('i');
		dot.className = 'atlas-here';
		if (!ownTip) dot.title = 'Você está aqui';
		dot.style.cssText = `left:${pct(current.left + current.width / 2, BASE_W)};top:${pct(current.top + current.height / 2, BASE_H)}`;
		layer.append(dot);
	}
	layer.prepend(svg);
	host.append(layer);
}

export const PIN_CSS = `
.atlas-marks{position:absolute;inset:0;pointer-events:none;z-index:3}
.atlas-marks svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.atlas-tag{position:absolute;pointer-events:auto;display:block;box-sizing:border-box;height:1.66%;min-height:15px;padding:0 6px;border:1px solid #000a;border-radius:3px;
	font:bold 10px/13px Arial,sans-serif;color:#1d1608;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;box-shadow:0 1px 3px #000c;text-align:center}
.atlas-tag:hover{filter:brightness(1.15);outline:1px solid #fff}
.atlas-here{position:absolute;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:50%;background:#5ee08a;border:2px solid #fff;box-sizing:border-box;box-shadow:0 0 0 4px #5ee08a55;pointer-events:none}
`;
