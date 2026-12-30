/** Miniatura de um mapa com o alfinete na célula (cartões, roda, editor). O desenho do mapa vem do `mapPicture`; as medidas, do servidor (Viagem.dims). */
import { mapPicture } from 'UI/Components/CacadasWindow/CacadasShared.js';
import V from './Viagem.js';

const SIDE = 512, pics = new Map();   // mapa -> Image pronta, ou a promessa dela
function picture(map) {
	if (!pics.has(map)) {
		pics.set(map, mapPicture(map).then(async url => {
			if (!url) { pics.delete(map); return null; }
			const img = new Image();
			img.src = url;
			await img.decode().catch(() => {});
			pics.set(map, img);
			return img;
		}));
	}
	return pics.get(map);
}
function geo(map) {
	const d = V.dims.get(map);
	if (!d?.w) return null;
	const max = Math.max(d.w, d.h), f = SIDE / max;
	return { f, ox: (max - d.w) / 2 * f, oy: (max - d.h) / 2 * f };
}
/** Fração (0 a 1) do quadrado do mapa → célula. */
export function toCell(map, fx, fy) {
	const g = geo(map);
	return g ? [Math.max(1, Math.round((fx * SIDE - g.ox) / g.f - .5)), Math.max(1, Math.round((SIDE - g.oy - fy * SIDE) / g.f - .5))] : null;
}
function pin(g, x, y, s, color) {
	g.beginPath();
	g.moveTo(x, y);
	g.bezierCurveTo(x - s * .2, y - s * .5, x - s * .55, y - s * .7, x - s * .55, y - s * 1.15);
	g.arc(x, y - s * 1.15, s * .55, Math.PI, 0);
	g.bezierCurveTo(x + s * .55, y - s * .7, x + s * .2, y - s * .5, x, y);
	g.closePath();
	g.fillStyle = color; g.strokeStyle = '#fff'; g.lineWidth = Math.max(1.5, s * .13);   // tema: desenho sobre a miniatura
	g.fill(); g.stroke();
	g.beginPath(); g.arc(x, y - s * 1.15, s * .2, 0, 7); g.fillStyle = '#fff'; g.fill();   // tema: desenho sobre a miniatura
}
/** Desenha no canvas: recorte em volta da célula (`zoom`) ou, sem célula, o mapa inteiro sem alfinete. Redesenha sozinho quando o mapa chega. */
export function paint(canvas, map, at, color = '#e04545', zoom = 2.4) {   // tema: dado, a cor do alfinete vem do grupo
	const g = canvas.getContext('2d'), n = canvas.width, pic = map && picture(map);
	const token = canvas.__viagem = {};
	g.fillStyle = '#20261c';   // tema: fundo da miniatura (as partes vazias do desenho do jogo são transparentes)
	g.fillRect(0, 0, n, n);
	if (!map) { g.clearRect(0, 0, n, n); return canvas; }
	if (pic instanceof Promise) { pic.then(img => { if (img && canvas.__viagem === token) paint(canvas, map, at, color, zoom); }); return canvas; }
	const k0 = geo(map), cell = at && k0 ? [k0.ox + (at[0] + .5) * k0.f, SIDE - k0.oy - (at[1] + .5) * k0.f] : null;
	const side = SIDE / (cell ? zoom : 1), clamp = v => Math.max(0, Math.min(SIDE - side, v - side / 2)), sx = cell ? clamp(cell[0]) : 0, sy = cell ? clamp(cell[1]) : 0;
	const k = n / side, r = (pic.naturalWidth || SIDE) / SIDE;
	g.drawImage(pic, sx * r, sy * r, side * r, side * r, 0, 0, n, n);
	if (cell) pin(g, (cell[0] - sx) * k, (cell[1] - sy) * k, Math.min(28, n * .13), color);
	return canvas;
}
export function thumb(size, map, at, color, zoom) {
	const c = document.createElement('canvas');
	c.width = c.height = size;
	return paint(c, map, at, color, zoom);
}
