/**
 * CartaArte — desenha uma carta de monstro inteira num canvas (#1697): arte, moldura, nome em Cinzel e o selo do elemento. Sem interface.
 * Quem usa: o CartaMonta (Editor de itens → aba Visual → Montar carta…). As molduras são do usuário; fontes em docs/editor-itens/cartas/.
 *
 *   await CartaArte.ready();                              // carrega molduras e fonte (uma vez)
 *   CartaArte.draw(canvas, { art, zoom, x, y, frame, name, ele, lv });
 *     art: imagem ou canvas (null = fundo vazio); zoom 1 = cobre a carta; x, y: de -1 a 1, quanto do que sobra vai para cada lado
 *     frame: 'normal' | 'mvp' (dourada) | 'chefe' (vermelha, caveira). Nas cartas do jogo, chefe comum usa a branca e a caveira também é de MVP; ele: 0-9 (a ordem do servidor); lv: 1-4
 *   CartaArte.slack(art, zoom)                            // { x, y }: px da carta que a arte pode andar para cada lado
 *   CartaArte.nameSize(name)                              // { size, squeeze }: o nome comprido diminui e, no limite, estreita
 */
import MOLDES from './CartaMoldes.js';

export const W = 864, H = 1152;
export const FRAMES = [['normal', 'Normal', 'Monstro comum ou chefe'], ['mvp', 'MVP', 'MVP que nasce em mapa'], ['chefe', 'MVP caveira', 'MVP de instância ou dungeon']];
/** Cor da bolinha: a das cartas oficiais, na ordem do servidor (Neutro, Água, Terra, Fogo, Vento, Veneno, Sagrado, Sombrio, Fantasma, Maldito). */
export const DOTS = ['#ffffff', '#033efe', '#03aa12', '#fe0303', '#c3eb1b', '#a521f5', '#55d9fe', '#000000', '#8a6e20', '#80004b'];   // tema: dado
const INK = '#282828', PAPER = '#ffffff', RING = '#8a8a8a';   // tema: dado (a carta é uma imagem, igual nos dois temas)
const FONT = 'CartaCinzel', DIGIT = "'Times New Roman', Times, serif";   // o 1 da Cinzel parece um I
const NAME = { x: 33, y: 55, w: 718, size: 42, min: 28 }, SEAL = { x: 783, y: 40, r: 14.5, num: 820, size: 42 };

const frames = {};
let loading = null;
const bytesOf = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
export function ready() {
	loading ||= (async () => {
		const face = new FontFace(FONT, bytesOf(MOLDES.cinzel));
		document.fonts.add(await face.load());
		await Promise.all(FRAMES.map(async ([k]) => { frames[k] = await createImageBitmap(new Blob([bytesOf(MOLDES[k])], { type: 'image/webp' })); }));
	})().catch(error => { loading = null; throw error; });
	return loading;
}

const sizeOf = art => ({ w: art.naturalWidth || art.width, h: art.naturalHeight || art.height });
const scaleOf = (art, zoom) => { const s = sizeOf(art); return Math.max(W / s.w, H / s.h) * zoom; };
export function slack(art, zoom) {
	const s = sizeOf(art), k = scaleOf(art, zoom);
	return { x: Math.max(0, (s.w * k - W) / 2), y: Math.max(0, (s.h * k - H) / 2) };
}

const probe = document.createElement('canvas').getContext('2d');
export function nameSize(name) {
	probe.font = `${NAME.size}px ${FONT}`;
	const full = probe.measureText(name).width || 1, size = Math.max(NAME.min, Math.min(NAME.size, Math.floor(NAME.size * NAME.w / full)));
	return { size, squeeze: Math.min(1, NAME.w / (full * size / NAME.size)) };
}
/** Texto escuro com contorno branco por fora, como no Photoshop do usuário: 2 px na moldura vermelha, 1 px nas claras (`line` = o dobro). */
function text(ctx, value, x, y, size, { squeeze = 1, align = 'left', line = 4, font = FONT } = {}) {
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(squeeze, 1);
	ctx.font = `${size}px ${font}`;
	ctx.textAlign = align;
	ctx.textBaseline = 'alphabetic';
	ctx.lineJoin = 'round';
	ctx.lineWidth = line;
	ctx.strokeStyle = PAPER;
	ctx.strokeText(value, 0, 0);
	ctx.fillStyle = INK;
	ctx.fillText(value, 0, 0);
	ctx.restore();
}

export function draw(canvas, { art = null, zoom = 1, x = 0, y = 0, frame = 'normal', name = '', ele = 0, lv = 1 }) {
	if (canvas.width !== W) canvas.width = W;
	if (canvas.height !== H) canvas.height = H;
	const ctx = canvas.getContext('2d');
	ctx.clearRect(0, 0, W, H);
	if (art) {
		// a arte só aparece dentro da carta: os cantos arredondados da moldura continuam vazios (brancos no BMP do jogo)
		const s = sizeOf(art), k = scaleOf(art, zoom), room = slack(art, zoom);
		ctx.save();
		ctx.beginPath();
		ctx.roundRect(8, 8, W - 16, H - 16, 14);
		ctx.clip();
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(art, W / 2 - s.w * k / 2 + x * room.x, H / 2 - s.h * k / 2 + y * room.y, s.w * k, s.h * k);
		ctx.restore();
	}
	if (frames[frame]) ctx.drawImage(frames[frame], 0, 0, W, H);
	const fit = nameSize(name), line = frame === 'chefe' ? 4 : 2;
	if (name) text(ctx, name, NAME.x, NAME.y - (NAME.size - fit.size) * 0.35, fit.size, { ...fit, line });
	const disc = (r, color) => { ctx.beginPath(); ctx.arc(SEAL.x, SEAL.y, r, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill(); };
	disc(SEAL.r + 4, RING);
	disc(SEAL.r + 3, PAPER);
	if (!ele) disc(SEAL.r + 1, RING);
	disc(SEAL.r, DOTS[ele] || DOTS[0]);
	text(ctx, String(lv), SEAL.num, NAME.y, SEAL.size, { align: 'center', line, font: DIGIT });
	return canvas;
}

export default { W, H, FRAMES, DOTS, ready, draw, slack, nameSize };
