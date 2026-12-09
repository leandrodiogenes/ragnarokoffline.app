/**
 * Personagem em canvas 2D, com roupa, cabelo, chapéus, capa e arma, pelo desenho do próprio jogo (Entity).
 * Usado pelo Legado. ACT de personagem: ação × 8 + direção (0 = de frente).
 */
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import Entity from 'Renderer/Entity/Entity.js';
import SpriteRenderer from 'Renderer/SpriteRenderer.js';
import Camera from 'Renderer/Camera.js';
import { paintSheet } from 'UI/Components/SpriteViewer/SpriteViewer.js';

const ATTACK = -2;   // o golpe da arma que o personagem usa
export const POSES = [['Parado', 0], ['Andando', 1], ['Sentado', 2], ['Pegando item', 3], ['Em guarda', 4], ['Atacando', ATTACK], ['Conjurando', 12], ['Apanhando', 6], ['Caído', 8]];
const MOVES = [...POSES.filter(p => p[1] !== ATTACK), ['Ataque 1', 5], ['Ataque 2', 10], ['Ataque 3', 11]];
const PARTS = ['body', 'head', 'weapon', 'shield', 'accessory', 'accessory2', 'accessory3', 'robe'];
const SIZE = 480, FOOT = 340;   // área de medir: os pés ficam em (SIZE / 2, FOOT)
const still = action => action === 0 || action === 2;   // parado e sentado: os quadros são o giro da cabeça

/** look: { job, sex, head, headpalette, bodypalette, body, weapon, shield, accessory, accessory2, accessory3, robe } */
export function makeChar(look, id) {
	const { body, robe, ...rest } = look, entity = new Entity();
	entity.set({ GID: `legado_${id}`, objecttype: Entity.TYPE_PC, name: '', ...rest });
	if (robe > 0) entity.robe = robe;
	if (body > 0) entity.body = body;   // roupa alternativa: o set() não cuida dela
	entity.hideShadow = true;
	entity.sound.play = () => {};       // senão cada golpe da animação faz barulho
	return entity;
}
/** Espera as imagens (até 4 s: peça sem arquivo não trava o resto). false = nem o corpo carregou. */
export async function loadChar(entity) {
	const has = part => { const f = entity.files[part]; return !f?.spr || !f.act || (Client.loadFile(f.spr) && Client.loadFile(f.act) && (!f.pal || Client.loadFile(f.pal))); };
	await new Promise(resolve => setTimeout(resolve, 50));   // a roupa alternativa troca o corpo com atraso
	for (let i = 0; i < 40 && !PARTS.map(has).every(Boolean); i++) await new Promise(resolve => setTimeout(resolve, 100));
	return !!entity.files.body.spr && !!entity.files.body.act && !!has('body') && !!actionOf(entity, 0, 0);
}
const realAction = (entity, action) => action === ATTACK ? [5, 10, 11][DB.getWeaponAction(entity.weapon, entity._job, entity._sex)] ?? 5 : action;
function actionOf(entity, action, direction) {
	const act = entity.files.body.act && Client.loadFile(entity.files.body.act);
	return act?.actions?.length ? act.actions[(action * 8 + direction) % act.actions.length] : null;
}
export function timing(entity, action, direction) {
	const act = actionOf(entity, realAction(entity, action), direction);
	return { count: act?.animations.length || 0, delay: still(action) ? 500 : Math.max(40, act?.delay || 150) };
}
/** Desenha com os pés na origem do ctx. Tocando, parado e sentado só movem os chapéus; pausado, `frame` gira a cabeça. */
function paint(ctx, entity, action, direction, frame, play = false) {
	const real = realAction(entity, action), camera = Camera.direction;
	Camera.direction = 0;
	entity.direction = direction;
	entity.action = real;
	entity.headDir = still(real) && !play ? frame : 0;
	Object.assign(entity.animation, { save: false, length: false, speed: false, next: false, tick: 0, repeat: true, play: play && still(real), frame: still(real) ? 0 : frame });
	try { SpriteRenderer.bind2DContext(ctx, 0, 0); entity.renderEntity(); } catch (_e) { /* peça ausente: sai sem ela */ } finally { Camera.direction = camera; }
}
const buffer = document.createElement('canvas');
buffer.width = buffer.height = SIZE;
const pen = buffer.getContext('2d', { willReadFrequently: true });
/** Área desenhada nos quadros pedidos: [[ação, direção, quadro]]. */
function measure(entity, list) {
	pen.setTransform(1, 0, 0, 1, 0, 0);
	pen.clearRect(0, 0, SIZE, SIZE);
	pen.translate(SIZE / 2, FOOT);
	for (const [action, direction, frame] of list) paint(pen, entity, action, direction, frame);
	const px = new Uint32Array(pen.getImageData(0, 0, SIZE, SIZE).data.buffer);
	let x1 = SIZE, y1 = SIZE, x2 = -1, y2 = -1;
	for (let i = 0; i < px.length; i++) if (px[i]) { const x = i % SIZE, y = (i - x) / SIZE; if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; y2 = y; }
	return x2 < 0 ? { x1: -40, y1: -110, x2: 40, y2: 0 } : { x1: x1 - SIZE / 2 - 2, y1: y1 - FOOT - 2, x2: x2 - SIZE / 2 + 3, y2: y2 - FOOT + 3 };
}
const boxes = new WeakMap();   // personagem -> Map(ação/direções -> área)
function boxOf(entity, action, directions) {
	let known = boxes.get(entity);
	if (!known) boxes.set(entity, known = new Map());
	const key = `${action}/${directions}`;
	if (!known.has(key)) known.set(key, measure(entity, directions.flatMap(d => Array.from({ length: timing(entity, action, d).count }, (_, f) => [action, d, f]))));
	return known.get(key);
}
/** Ajusta ao canvas, até `max` vezes o tamanho original. */
export function drawChar(canvas, entity, { action = 0, direction = 0, time = Date.now(), play = true, directions = [direction], max = 2, zoom = 1 } = {}) {
	const ctx = canvas.getContext('2d'), box = boxOf(entity, action, directions), { count, delay } = timing(entity, action, direction);
	const scale = Math.min(max, (canvas.width - 8) / (box.x2 - box.x1), (canvas.height - 8) / (box.y2 - box.y1)) * zoom;
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.clearRect(0, 0, canvas.width, canvas.height);
	ctx.imageSmoothingEnabled = scale < 1;
	ctx.translate(canvas.width / 2, canvas.height / 2);
	ctx.scale(scale, scale);
	ctx.translate(-(box.x1 + box.x2) / 2, -(box.y1 + box.y2) / 2);
	paint(ctx, entity, action, direction, count ? Math.floor(time / delay) % count : 0, play);
}
const ALL = [0, 1, 2, 3, 4, 5, 6, 7];
/** Fonte para o SpriteViewer. */
export async function charSource(entity) {
	if (!await loadChar(entity)) return null;
	const action = i => MOVES[i][1];
	return {
		actions: MOVES.map(m => m[0]),
		frames: (i, d) => timing(entity, action(i), d),
		draw: (canvas, view) => drawChar(canvas, entity, { ...view, action: action(view.action), directions: ALL, max: 6 }),
		sheet: canvas => paintSheet(canvas, MOVES.flatMap(([name, a]) => [0, 4].map(d => ({ title: d ? '' : name, count: timing(entity, a, d).count, box: boxOf(entity, a, [d]), draw: (ctx, f) => paint(ctx, entity, a, d, f) }))))
	};
}
