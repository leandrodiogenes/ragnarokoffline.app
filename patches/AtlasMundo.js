/**
 * Atlas (épico 22, #342, #343): marcas dos títulos e favoritos no mapa-múndi.
 * #376: cada quadro marcado ganha contorno na cor do grupo e um pino (★ favorito, ✎ só título, com contador); os nomes vão em
 * balões só quando cabem sem cobrir outro (escolha "Nomes"), na lista "Marcados neste mundo" e no tooltip de mapa.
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
// #678: nome de mapa já dobrado, por id (cada balão de dungeon dobrava o nome de todos os mapas a cada desenho)
const foldedNames = new Map();
function foldedName(id) {
	let v = foldedNames.get(id);
	if (v === undefined) { v = fold(DB.getMapName(`${id}.rsw`, '')); if (v) foldedNames.set(id, v); }
	return v;
}
export function mapOfSection(section, known) {
	if ((section.type || 0) === 0) return section.id;
	const want = fold(section.name).replace(/\s+1$/, '');
	const hits = known.filter(id => foldedName(id).startsWith(want)).sort();
	return hits[0] || section.id;
}

// ---------------------------------------------------------------- marcas (#376): contorno, pino, nome quando cabe
const pct = (v, total) => `${(v / total * 100).toFixed(3)}%`;
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const regionKey = r => `${r.id || ''}_${r.left}_${r.top}_${r.width}`;
let measure = null;
const pinObservers = new Set();
/** Largura do texto do balão em px de tela (fonte bold 11px Arial). */
function textWidth(text) {
	if (!measure) { measure = document.createElement('canvas').getContext('2d'); measure.font = 'bold 11px Arial'; }
	return measure.measureText(text).width;
}

/**
 * Marcas agrupadas por quadro: pins [{ key, region, label, color, fav, group }] -> [{ region, list }] (o 1º da lista é o que aparece).
 * `show(pin)` = passa no filtro.
 */
export function regionsOf(pins, show = () => true) {
	const byReg = new Map();
	for (const p of pins) {
		const k = regionKey(p.region);
		(byReg.get(k) || byReg.set(k, { key: k, region: p.region, list: [] }).get(k)).list.push(p);
	}
	for (const g of byReg.values()) g.list.sort((a, b) => show(b) - show(a) || !!b.fav - !!a.fav);
	return [...byReg.values()];
}

/**
 * Balões de nome: mede o texto de verdade e só põe onde não cobre outro balão nem outro quadro marcado ("quando cabem").
 * k = px de tela por px da arte. names 'all': o que não coube vai em cima do quadro mesmo assim.
 */
export function layoutTags(groups, k, names = 'fit') {
	const placed = [], rects = groups.map(g => ({ x: g.region.left, y: g.region.top, w: g.region.width, h: g.region.height }));
	const out = [];
	for (const g of groups) {
		const first = g.list[0], text = g.list.length > 1 ? `${first.label} +${g.list.length - 1}` : first.label;
		const w = (textWidth(text) + 16) / k, h = 18 / k, r = g.region, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
		let best = null;
		for (const d of [26, 44, 66, 92]) {
			for (const deg of [-90, -45, -135, 0, 180, 45, 135, 90]) {
				const rad = deg * Math.PI / 180, bx = cx + Math.cos(rad) * (r.width / 2 + d), by = cy + Math.sin(rad) * (r.height / 2 + d);
				const box = { x: bx - w / 2, y: by - h / 2, w, h };
				if (box.x < 2 || box.y < 2 || box.x + w > BASE_W - 2 || box.y + h > BASE_H - 2) continue;
				if (placed.some(q => overlaps(q, box)) || rects.some(q => overlaps(q, box))) continue;
				best = box; break;
			}
			if (best) break;
		}
		if (!best && names === 'all') best = { x: Math.max(2, Math.min(BASE_W - w - 2, cx - w / 2)), y: Math.max(2, r.top - h - 6 - placed.length % 3 * h), w, h };
		if (!best) continue;
		placed.push(best);
		out.push({ g, text, box: best });
	}
	return out;
}

/**
 * Desenha as marcas dentro de `host` (que cobre a arte inteira): contorno do quadro na cor do grupo, um pino por quadro
 * (★ favorito, ✎ só título, número quando há vários mapas marcados ali) e, pela escolha "Nomes", balões que não cobrem nada.
 *   pins: [{ key: mapa, region, label, color, fav }]
 *   opts: { onPick(map), current: quadro do "você está aqui", names: 'off'|'fit'|'all', show(pin) (filtro) }
 * Pino, balão e contorno levam data-reg (quadro) e data-map (o 1º mapa que passa no filtro): o tooltip de mapa usa.
 */
export function drawPins(host, pins, { onPick, current, names = 'fit', show = () => true } = {}) {
	host.querySelectorAll('.atlas-marks').forEach(n => n.remove());
	const layer = document.createElement('div');
	layer.className = 'atlas-marks';
	const groups = regionsOf(pins, show);
	const mk = (tag, cls) => { const n = document.createElement(tag); n.className = cls; return n; };
	for (const g of groups) {
		const r = g.region, on = g.list.some(show), first = g.list[0], color = first.color;
		const box = mk('div', `atlas-reg${on ? '' : ' dim'}`);
		box.dataset.reg = g.key;
		box.style.cssText = `left:${pct(r.left, BASE_W)};top:${pct(r.top, BASE_H)};width:${pct(r.width, BASE_W)};height:${pct(r.height, BASE_H)};--c:${color}`;
		const pin = mk('button', `atlas-pin${g.list.some(p => p.fav) ? '' : ' title'}${on ? '' : ' dim'}`);
		pin.dataset.reg = g.key;
		pin.dataset.map = first.key;
		pin.style.cssText = `left:${pct(r.left + r.width - 4, BASE_W)};top:${pct(r.top + 4, BASE_H)};--c:${color}`;
		const icon = mk('span', '');
		icon.textContent = g.list.some(p => p.fav) ? '★' : '✎';
		pin.append(icon);
		if (g.list.length > 1) { const n = mk('i', ''); n.textContent = String(g.list.length); pin.append(n); }
		layer.append(box, pin);
	}
	const draw = () => {
		layer.querySelectorAll('.atlas-tag,svg').forEach(n => n.remove());
		if (names === 'off') return;
		const k = (host.clientWidth || BASE_W) / BASE_W;
		const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		svg.setAttribute('viewBox', `0 0 ${BASE_W} ${BASE_H}`);
		svg.setAttribute('preserveAspectRatio', 'none');
		for (const t of layoutTags(groups.filter(g => g.list.some(show)), k, names)) {
			const r = t.g.region, first = t.g.list[0], line = document.createElementNS(svg.namespaceURI, 'line');
			for (const [a, v] of Object.entries({ x1: r.left + r.width - 4, y1: r.top + 4, x2: t.box.x + t.box.w / 2, y2: t.box.y + t.box.h / 2, stroke: first.color, 'stroke-width': 1.3 / k }))
				line.setAttribute(a, v);
			svg.append(line);
			const tag = mk('button', `atlas-tag${t.g.list.some(p => p.fav) ? '' : ' title'}`);
			tag.textContent = t.text;
			tag.dataset.reg = t.g.key;
			tag.dataset.map = first.key;
			tag.style.cssText = `left:${pct(t.box.x + t.box.w / 2, BASE_W)};top:${pct(t.box.y + t.box.h / 2, BASE_H)};--c:${first.color}`;
			layer.append(tag);
		}
		layer.prepend(svg);
	};
	if (current) {
		const dot = mk('i', 'atlas-here');
		dot.style.cssText = `left:${pct(current.left + current.width / 2, BASE_W)};top:${pct(current.top + current.height / 2, BASE_H)}`;
		layer.append(dot);
	}
	layer.addEventListener('mousedown', e => { if (e.target.closest('.atlas-pin,.atlas-tag')) e.stopPropagation(); });
	layer.addEventListener('click', e => {
		const t = e.target.closest('.atlas-pin,.atlas-tag');
		if (!t) return;
		e.preventDefault(); e.stopPropagation();
		onPick?.(t.dataset.map);
	});
	host.append(layer);
	// o tamanho do texto depende do tamanho do mapa na tela: mede depois de montado e quando muda
	draw();
	if (!host.clientWidth) requestAnimationFrame(draw);
	if (typeof ResizeObserver === 'function') {
		// #678: cada desenho do mapa-múndi monta um mapa novo; o observador do antigo só se desligava se ele mudasse de
		// tamanho, o que fora da tela não acontece. Desliga aqui os de mapas que já saíram.
		for (const o of pinObservers) if (!o.layer.isConnected) { o.ro.disconnect(); pinObservers.delete(o); }
		let w = host.clientWidth;
		const ro = new ResizeObserver(() => { if (!layer.isConnected) { ro.disconnect(); return; } if (host.clientWidth !== w) { w = host.clientWidth; draw(); } });
		ro.observe(host);
		pinObservers.add({ ro, layer });
	}
	return layer;
}

/** Acende (ou apaga, reg = '') as marcas de um quadro: pino, contorno e balão (lista e mapa conversam). */
export function hotPins(host, reg) {
	host.querySelectorAll('.atlas-marks [data-reg]').forEach(n => n.classList.toggle('hot', !!reg && n.dataset.reg === reg));
}

export const PIN_CSS = `
.atlas-marks{position:absolute;inset:0;pointer-events:none;z-index:3}
.atlas-marks svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:1}
.atlas-reg{position:absolute;border-radius:min(3px, var(--ui-r-max, 99px));pointer-events:none;box-shadow:inset 0 0 0 1.5px var(--c);background:color-mix(in srgb,var(--c) 18%,transparent);transition:box-shadow .15s,background .15s}
.atlas-reg.hot{box-shadow:inset 0 0 0 2px #fff,0 0 0 3px var(--c),0 0 18px 4px var(--c);background:color-mix(in srgb,var(--c) 35%,transparent);z-index:2}
.atlas-reg.dim,.atlas-pin.dim{opacity:.25}.atlas-pin.dim{pointer-events:none}
.atlas-pin{position:absolute;z-index:3;pointer-events:auto;width:22px;height:22px;margin:-11px 0 0 -11px;padding:0;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:var(--c);
	border:2px solid #fff;box-shadow:0 2px 5px #000c;cursor:pointer;display:grid;place-items:center;transition:transform .12s;box-sizing:border-box}
.atlas-pin span{transform:rotate(45deg);font:bold 11px/1 Arial;color:#1d1608}
.atlas-pin:hover,.atlas-pin.hot{transform:rotate(-45deg) scale(1.25);z-index:5}
.atlas-pin.title{background:#dcdcdc}
.atlas-pin i{position:absolute;right:-9px;top:-9px;transform:rotate(45deg);min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:#141821;color:#fff;
	border:1px solid #fff;font:bold 10px/14px Arial;font-style:normal;text-align:center;box-sizing:border-box}
.atlas-tag{position:absolute;z-index:4;pointer-events:auto;transform:translate(-50%,-50%);white-space:nowrap;padding:2px 7px;border-radius:min(4px, var(--ui-r-max, 99px));font:bold 11px/14px Arial,sans-serif;color:#1d1608;
	background:var(--c);border:1px solid #000a;box-shadow:0 1px 4px #000c;cursor:pointer;box-sizing:border-box}
.atlas-tag.title{background:#dcdcdc}
.atlas-tag:hover,.atlas-tag.hot{outline:2px solid #fff;z-index:6}
.atlas-here{position:absolute;z-index:3;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:50%;background:#5ee08a;border:2px solid #fff;box-sizing:border-box;box-shadow:0 0 0 4px #5ee08a55;pointer-events:none}
`;
