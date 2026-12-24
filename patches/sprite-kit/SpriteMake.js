/**
 * UI/Components/SpriteKit/SpriteMake.js — montar um .spr + .act a partir de imagens (#1210). Sem nada do jogo.
 *
 *   import SpriteMake from 'UI/Components/SpriteKit/SpriteMake.js';
 *   const pics = await SpriteMake.open([file, ...]);     // imagens na ordem do nome, ou uma animada (GIF, WebP, APNG): { frames: [canvas], delay }
 *   const { spr, act } = SpriteMake.build(pics.frames, { height: 100, delay: 150, pink: true });
 *
 * O desenho sai com uma ação só (parado), igual nas 8 direções, com o pé da imagem no centro da célula. Cor real, com transparência.
 */
export const MAX_FRAMES = 60, MAX_PIXELS = 10 * 1024 * 1024, MAX_SIDE = 1000;
export const IMAGE = /\.(png|jpe?g|webp|gif|bmp|apng)$/i;

const canvasOf = (image, w, h) => { const c = new OffscreenCanvas(w, h); c.getContext('2d', { willReadFrequently: true }).drawImage(image, 0, 0); return c; };
async function still(file) {
	let b;
	try { b = await createImageBitmap(file); } catch { throw new Error(`Não consegui abrir ${file.name}. Use PNG, JPG, WebP, GIF ou BMP.`); }
	return canvasOf(b, b.width, b.height);
}
/** Quadros de uma imagem animada; null = não é animada, ou este navegador não sabe ler. */
async function moving(file) {
	if (typeof ImageDecoder === 'undefined' || !/(gif|webp|png)$/i.test(file.type) || !await ImageDecoder.isTypeSupported(file.type)) return null;
	const dec = new ImageDecoder({ data: await file.arrayBuffer(), type: file.type });
	try {
		await dec.tracks.ready;
		await dec.completed;
		const n = dec.tracks.selectedTrack?.frameCount || 1, frames = [];
		if (n < 2) return null;
		let total = 0;
		for (let i = 0; i < Math.min(n, MAX_FRAMES); i++) {
			const { image } = await dec.decode({ frameIndex: i });
			total += (image.duration || 100000) / 1000;
			frames.push(canvasOf(image, image.displayWidth, image.displayHeight));
			image.close();
		}
		return { frames, delay: Math.round(total / frames.length), cut: n > MAX_FRAMES };
	} finally { dec.close(); }
}
export async function open(files) {
	const list = [...files].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
	if (!list.length) throw new Error('Nenhuma imagem.');
	if (list.length > MAX_FRAMES) throw new Error(`São ${list.length} imagens; cabem até ${MAX_FRAMES} quadros.`);
	if (list.length === 1) { const m = await moving(list[0]).catch(() => null); if (m) return m; }
	return { frames: await Promise.all(list.map(still)), delay: 150, cut: false };
}

function noPink(canvas) {
	const c = canvasOf(canvas, canvas.width, canvas.height), ctx = c.getContext('2d'), d = ctx.getImageData(0, 0, c.width, c.height), p = d.data;
	for (let i = 0; i < p.length; i += 4) if (p[i] > 250 && p[i + 1] < 5 && p[i + 2] > 250) p[i + 3] = 0;
	ctx.putImageData(d, 0, 0);
	return c;
}
/** Todos os quadros no mesmo tamanho, juntos pelo pé, com a altura pedida. */
function scaled(frames, height, pink) {
	const w = Math.max(...frames.map(f => f.width)), h = Math.max(...frames.map(f => f.height)), k = Math.min(height / h, MAX_SIDE / w), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
	if (W * H * frames.length > MAX_PIXELS) throw new Error('Ficou grande demais: diminua a altura ou use menos quadros.');
	return frames.map(f => {
		const c = new OffscreenCanvas(W, H), ctx = c.getContext('2d', { willReadFrequently: true });
		ctx.imageSmoothingEnabled = k !== 1;
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(pink ? noPink(f) : f, (w - f.width) / 2 * k, (h - f.height) * k, f.width * k, f.height * k);
		return ctx.getImageData(0, 0, W, H);
	});
}
export function build(frames, { height = 100, delay = 150, pink = true } = {}) {
	const pics = scaled(frames, height, pink), { width: w, height: h } = pics[0], spr = new Uint8Array(8 + pics.length * (4 + w * h * 4) + 1024), v = new DataView(spr.buffer);
	spr.set([0x53, 0x50, 0, 2]);          // SP 2.0
	v.setUint16(6, pics.length, true);    // nenhum quadro de paleta; só os de cor real
	let at = 8;
	for (const { data } of pics) {
		v.setUint16(at, w, true);
		v.setUint16(at + 2, h, true);
		at += 4;
		for (let y = h - 1; y >= 0; y--) for (let x = 0; x < w; x++, at += 4) {   // no arquivo: de baixo para cima, em ABGR
			const i = (y * w + x) * 4;
			spr[at] = data[i + 3]; spr[at + 1] = data[i + 2]; spr[at + 2] = data[i + 1]; spr[at + 3] = data[i];
		}
	}
	const FRAME = 32 + 4 + 16 + 4 + 4 + 4 + 4 + 4, act = new Uint8Array(16 + 8 * (4 + pics.length * FRAME) + 4 + 8 * 4), a = new DataView(act.buffer);
	act.set([0x41, 0x43, 2, 2]);          // AC 2.2: a primeira versão com o tempo de cada ação
	a.setUint16(4, 8, true);
	at = 16;
	for (let dir = 0; dir < 8; dir++) {
		a.setUint32(at, pics.length, true);
		at += 4;
		for (let i = 0; i < pics.length; i++) {
			at += 32;
			a.setUint32(at, 1, true);                       // uma camada
			a.setInt32(at + 4, 0, true);
			a.setInt32(at + 8, -Math.floor(h / 2), true);   // a posição é a do meio da imagem
			a.setInt32(at + 12, i, true);
			a.setInt32(at + 16, 0, true);                   // sem espelho
			act.fill(255, at + 20, at + 24);
			a.setFloat32(at + 24, 1, true);
			a.setInt32(at + 28, 0, true);                   // ângulo
			a.setInt32(at + 32, 1, true);                   // quadro de cor real
			a.setInt32(at + 36, -1, true);                  // sem som
			at += 40;
		}
	}
	at += 4;                              // nenhum arquivo de som
	for (let dir = 0; dir < 8; dir++, at += 4) a.setFloat32(at, Math.max(40, delay) / 24, true);
	return { spr, act, width: w, height: h };
}

export default { open, build, IMAGE, MAX_FRAMES };
