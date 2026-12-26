/**
 * Sprites de monstro em canvas 2D, direto do SPR/ACT do jogo: animação ajustada ao tamanho do
 * canvas, qualquer ação e direção, e a folha com todos os quadros. Usado pelo Bestiário.
 * ACT de monstro: ação × 8 + direção (0 = de frente, no sentido horário).
 */
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import SPR from 'Loaders/Sprite.js';
import ACT from 'Loaders/Action.js';
import { paintBounds, paintGrid, paintSheet } from 'UI/Components/SpriteViewer/SpriteViewer.js';

const ACTIONS = ['Parado', 'Andando', 'Atacando', 'Apanhando', 'Morrendo', 'Especial 1', 'Especial 2', 'Especial 3'];

const cache = new Map();   // monstro -> Promise<{ spr, act } | null>
/** O objeto de cada monstro é sempre o mesmo: as janelas guardam ele. Quando o desenho muda (Editor de monstros), troca-se o conteúdo e os
 *  canvas já pintados são refeitos, sem cada janela precisar saber (#1049). */
const known = new Map();   // monstro -> { spr, act, boxes? }
const load = path => new Promise(resolve => { try { Client.loadFile(path, data => resolve(data || null), () => resolve(null)); } catch (_e) { resolve(null); } });
/** Sprite do monstro; null se ele não tem (modelo 3D, invisível, arquivo ausente). */
export function loadMob(id) {
	id = Number(id);
	if (!cache.has(id)) {
		const path = DB.getBodyPath(id, 0);
		const job = (!path || /\.gr2$/i.test(path) ? Promise.resolve([]) : Promise.all([load(`${path}.spr`), load(`${path}.act`)])).then(([spr, act]) => {
			if (cache.has(id) && cache.get(id) !== job) return cache.get(id);   // mudou de novo enquanto lia
			if (!spr?.frames || !act?.actions?.length) { cache.delete(id); return null; }   // pode ser passageiro (mapa carregando)
			const mob = known.get(id);
			if (!mob) { known.set(id, { spr, act }); return known.get(id); }
			if (mob.spr !== spr || mob.act !== act) { Object.assign(mob, { spr, act, boxes: {} }); repaint(mob); }
			return mob;
		});
		cache.set(id, job);
	}
	return cache.get(id);
}
/** O desenho do monstro mudou: lê o arquivo novo e atualiza quem já o mostra. */
export function forget(id) {
	cache.delete(Number(id));
	if (known.has(Number(id))) loadMob(id);
}
let painted = [];   // WeakRef dos canvas; o último desenho de cada um fica em `last`
const last = new WeakMap();
function remember(canvas, mob, opts) {
	if (!last.has(canvas)) {
		if (painted.length > 3000) painted = painted.filter(r => r.deref());
		painted.push(new WeakRef(canvas));
	}
	last.set(canvas, { mob, opts });
}
function repaint(mob) {
	painted = painted.filter(r => r.deref());
	for (const r of painted) { const c = r.deref(), l = c && last.get(c); if (l?.mob === mob) drawMob(c, mob, l.opts); }
}
/** Um número que só este client conhece passa a ter este desenho (mobOfBytes): prévia do que ainda não foi gravado (#1358). */
export function lend(id, mob) { known.set(Number(id), mob); cache.set(Number(id), Promise.resolve(mob)); }
/** Sprite de bytes que ainda não estão no jogo (envio de arquivo). */
export function mobOfBytes(spr, act) {
	const buffer = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
	return { spr: new SPR(buffer(spr)).compile(), act: new ACT(buffer(act)).compile() };
}
/** Sprite pelo nome do arquivo em data/sprite/몬스터/ (sem guardar): o desenho de um rascunho, que ainda não é de nenhum monstro. */
export async function loadArt(name) {
	const path = `data/sprite/\xb8\xf3\xbd\xba\xc5\xcd/${name.toLowerCase()}`;
	const [spr, act] = await Promise.all([load(`${path}.spr`), load(`${path}.act`)]);
	return spr?.frames && act?.actions?.length ? { spr, act } : null;
}
const actionCount = mob => Math.max(1, Math.min(ACTIONS.length, Math.floor(mob.act.actions.length / 8)));
const actionOf = (mob, action, direction) => mob.act.actions[action * 8 + direction] || mob.act.actions[direction] || mob.act.actions[0];

/** Quadros da animação e duração de cada um, em ms. */
function timing(mob, action, direction) {
	const act = actionOf(mob, action, direction);
	return { count: act.animations.length, delay: Math.max(40, act.delay || 150) };
}

const images = new WeakMap();   // quadro do SPR -> Map(cor -> canvas)
function image(spr, frame, color) {
	const key = color.join();
	let byColor = images.get(frame);
	if (!byColor) images.set(frame, byColor = new Map());
	if (byColor.has(key)) return byColor.get(key);
	const canvas = document.createElement('canvas');
	canvas.width = frame.width; canvas.height = frame.height;
	const ctx = canvas.getContext('2d'), out = ctx.createImageData(frame.width, frame.height), { data } = out, pal = spr.palette;
	for (let i = 0, n = frame.width * frame.height; i < n; i++) {
		const from = frame.type === 1 ? i * 4 : frame.data[i] * 4, src = frame.type === 1 ? frame.data : pal;
		if (frame.type !== 1 && !from) continue;   // índice 0 = transparente
		for (let c = 0; c < 3; c++) data[i * 4 + c] = src[from + c] * color[c];
		data[i * 4 + 3] = (frame.type === 1 ? src[from + 3] : 255) * color[3];
	}
	ctx.putImageData(out, 0, 0);
	byColor.set(key, canvas);
	return canvas;
}
/** Camadas visíveis de um quadro da animação. Os quadros RGBA vêm depois dos de paleta, a partir do `old_rgba_index`. Não use o `rgba_index`:
 *  ele vira 0 quando o mundo carregou o sprite antes (`to_rgba`), e a chama virava uma cópia pequena do monstro (#1087). */
function layers(mob, anim) {
	const out = [];
	for (const layer of anim?.layers || []) {
		if (layer.index < 0) continue;
		const frame = mob.spr.frames[layer.index + (layer.spr_type === 1 ? mob.spr.old_rgba_index : 0)];
		if (frame?.width > 0 && frame.height > 0) out.push({ layer, frame });
	}
	return out;
}
function grow(box, mob, anim) {
	for (const { layer, frame } of layers(mob, anim)) {
		const w = (frame.originalWidth || frame.width) * Math.abs(layer.scale[0]) / 2, h = (frame.originalHeight || frame.height) * Math.abs(layer.scale[1]) / 2, r = layer.angle ? Math.hypot(w, h) : 0;
		box.x1 = Math.min(box.x1, layer.pos[0] - (r || w)); box.x2 = Math.max(box.x2, layer.pos[0] + (r || w));
		box.y1 = Math.min(box.y1, layer.pos[1] - (r || h)); box.y2 = Math.max(box.y2, layer.pos[1] + (r || h));
	}
	return box;
}
const empty = () => ({ x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity });
/** Área ocupada pela ação inteira nas direções pedidas: o desenho não pula de um quadro para outro. */
export function bounds(mob, action, directions = [0]) {
	const box = empty();
	for (const d of directions) for (const anim of actionOf(mob, action, d).animations) grow(box, mob, anim);
	return Object.assign(box.x2 > box.x1 ? box : { x1: -20, y1: -40, x2: 20, y2: 0 }, { of: mob.act });
}
function paint(ctx, mob, anim, rects = null) {
	for (const { layer, frame } of layers(mob, anim)) {
		ctx.save();
		ctx.translate(layer.pos[0], layer.pos[1]);
		ctx.rotate(layer.angle * Math.PI / 180);
		ctx.scale(layer.scale[0] * (layer.is_mirror ? -1 : 1), layer.scale[1]);
		ctx.drawImage(image(mob.spr, frame, layer.color), -frame.width / 2, -frame.height / 2);
		rects?.push({ m: ctx.getTransform(), sw: frame.originalWidth || frame.width, sh: frame.originalHeight || frame.height, dx: -frame.width / 2, dy: -frame.height / 2, dw: frame.width, dh: frame.height });
		ctx.restore();
	}
}
/** Desenha o quadro do momento, centralizado e do maior tamanho que cabe (até `max` vezes). `grid`, `outline`: grade de pixels e contorno dos
 *  quadros do .spr; `panX/panY`: deslocamento em pixels do canvas (SpriteViewer com `pan`). */
export function drawMob(canvas, mob, opts = {}) {
	const { action = 0, direction = 0, time = Date.now(), max = 3, zoom = 1, grid = false, outline = false, panX = 0, panY = 0 } = opts;
	// a área que a janela mediu só vale para o desenho de quando mediu
	const box = opts.box?.of === mob.act ? opts.box : ((mob.boxes ||= {})[`${action}|${direction}`] ||= bounds(mob, action, [direction]));
	remember(canvas, mob, opts);
	const ctx = canvas.getContext('2d'), act = actionOf(mob, action, direction), list = act.animations;
	const scale = Math.min(max, (canvas.width - 8) / (box.x2 - box.x1), (canvas.height - 8) / (box.y2 - box.y1)) * zoom;
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.clearRect(0, 0, canvas.width, canvas.height);
	if (!list.length) return;
	ctx.imageSmoothingEnabled = scale < 1;
	ctx.translate(canvas.width / 2 + panX, canvas.height / 2 + panY);
	ctx.scale(scale, scale);
	ctx.translate(-(box.x1 + box.x2) / 2, -(box.y1 + box.y2) / 2);
	if (grid) paintGrid(ctx, canvas, scale, (box.x1 + box.x2) / 2 - panX / scale, (box.y1 + box.y2) / 2 - panY / scale);
	const rects = outline ? [] : null;
	paint(ctx, mob, list[Math.floor(time / timing(mob, action, direction).delay) % list.length], rects);
	if (rects) paintBounds(ctx, canvas, rects);
}
/** Folha de sprites: cada ação, de frente e de costas, com os quadros em sequência. */
function sheet(canvas, mob) {
	const rows = [];
	for (let a = 0; a < actionCount(mob); a++) {
		let title = ACTIONS[a];
		for (const d of [0, 4]) {
			const seen = new Set(), list = actionOf(mob, a, d).animations.filter(anim => { const key = JSON.stringify(anim.layers); if (!layers(mob, anim).length || seen.has(key)) return false; seen.add(key); return true; });
			if (!list.length) continue;
			rows.push({ title, count: list.length, box: list.reduce((b, anim) => grow(b, mob, anim), empty()), draw: (ctx, i) => paint(ctx, mob, list[i]) });
			title = '';
		}
	}
	paintSheet(canvas, rows);
}
const ALL = [0, 1, 2, 3, 4, 5, 6, 7];
/** Fonte para o SpriteViewer, ou null se o monstro não tem sprite. `grid()` / `bounds()`: ver `pixelTools` do SpriteViewer. */
export async function mobSource(id, { grid = () => false, bounds: outline = () => false } = {}) {
	const mob = typeof id === 'object' ? await id : await loadMob(id), boxes = [];   // número, ou o sprite já lido (loadMob, mobOfBytes)
	return mob && {
		actions: ACTIONS.slice(0, actionCount(mob)),
		frames: (action, direction) => timing(mob, action, direction),
		draw: (canvas, { action, direction, time, zoom, panX, panY }) => drawMob(canvas, mob, { action, direction, time, zoom, panX, panY, grid: grid(), outline: outline(), max: 6, box: boxes[action] ||= bounds(mob, action, ALL) }),
		sheet: canvas => sheet(canvas, mob)
	};
}
