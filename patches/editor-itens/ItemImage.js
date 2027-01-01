/**
 * UI/Components/ItemEditor/ItemImage.js — imagens do editor de itens no jogo (#930). Sem dependências do jogo.
 *
 * Monta, no próprio client, os arquivos que o launcher grava (ver launcher/itemfiles.py):
 *   - ícone 24x24 em BMP de 24 bits, fundo magenta (#FF00FF) onde a imagem é transparente;
 *   - arte 75x100 em BMP de 24 bits, fundo branco;
 *   - sprite no chão: SPR 2.0 de um quadro, indexado, magenta = índice 0 (mesmo formato do item_catalog.py).
 * Também lê bytes do servidor de arquivos (:3338) e decodifica BMP/PNG para canvas.
 */

export const ICON = { w: 24, h: 24 };
export const ART = { w: 75, h: 100 };

/** Endereço do servidor de arquivos para um caminho do client (nomes coreanos em latin-1, como o FileManager.getHTTP). */
export function assetUrl(path) {
	const base = String(globalThis.ROConfig?.remoteClient || '/');
	return (base.endsWith('/') ? base : base + '/') + String(path).replace(/\\/g, '/').replace(/[^/]+/g, a => encodeURIComponent(a));
}
// Começo de cada tipo de arquivo: resposta que não bate (página de erro, HTML de um servidor de teste) conta como "não existe"
const MAGIC = { bmp: 'BM', spr: 'SP', act: 'AC', pal: null };
/** Bytes de um arquivo do jogo, ou null (404 ou conteúdo que não é do tipo da extensão). Sempre do servidor: os nomes são versionados. */
export async function fetchBytes(path) {
	try {
		const r = await fetch(assetUrl(path), { cache: 'no-store' });
		if (!r.ok) return null;
		const bytes = new Uint8Array(await r.arrayBuffer());
		const magic = MAGIC[String(path).split('.').pop().toLowerCase()];
		if (magic && (bytes.length < 2 || String.fromCharCode(bytes[0], bytes[1]) !== magic)) return null;
		return bytes;
	} catch {
		return null;
	}
}

/** Imagem (BMP, PNG, JPG, GIF, WEBP) de bytes ou arquivo → HTMLImageElement carregada. */
export function loadImage(source) {
	return new Promise((resolve, reject) => {
		const blob = source instanceof Blob ? source : new Blob([source]);
		const url = URL.createObjectURL(blob);
		const img = new Image();
		img.onload = () => {
			URL.revokeObjectURL(url);
			resolve(img);
		};
		img.onerror = () => {
			URL.revokeObjectURL(url);
			reject(new Error('Não consegui ler a imagem.'));
		};
		img.src = url;
	});
}

/** BMP do jogo: o magenta vira transparente (como o client mostra). */
function keyMagenta(ctx, w, h) {
	const d = ctx.getImageData(0, 0, w, h);
	for (let i = 0; i < d.data.length; i += 4) {
		if (d.data[i] > 240 && d.data[i + 1] < 16 && d.data[i + 2] > 240) d.data[i + 3] = 0;
	}
	ctx.putImageData(d, 0, 0);
}

/**
 * Corta a borda vazia (#926): transparente, ou da cor do canto quando a imagem não tem transparência (print com fundo branco).
 * Devolve um canvas só com o desenho (folga de 1 px) ou a própria imagem se não houver o que cortar.
 */
function trimmed(src) {
	const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
	if (!w || !h || w * h > 16e6) return src;
	const t = document.createElement('canvas');
	t.width = w;
	t.height = h;
	const tc = t.getContext('2d', { willReadFrequently: true });
	tc.drawImage(src, 0, 0);
	const d = tc.getImageData(0, 0, w, h).data;
	let alpha = false;
	for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { alpha = true; break; }
	const [r0, g0, b0] = [d[0], d[1], d[2]];
	const empty = i => (alpha ? d[i + 3] < 12 : Math.abs(d[i] - r0) + Math.abs(d[i + 1] - g0) + Math.abs(d[i + 2] - b0) < 24);
	let x0 = w, y0 = h, x1 = -1, y1 = -1;
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			if (empty((y * w + x) * 4)) continue;
			if (x < x0) x0 = x;
			if (x > x1) x1 = x;
			if (y < y0) y0 = y;
			if (y > y1) y1 = y;
		}
	}
	if (x1 < 0) return src;
	x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(w - 1, x1 + 1); y1 = Math.min(h - 1, y1 + 1);
	if (x0 === 0 && y0 === 0 && x1 === w - 1 && y1 === h - 1) return src;
	const c = document.createElement('canvas');
	c.width = x1 - x0 + 1;
	c.height = y1 - y0 + 1;
	c.getContext('2d').drawImage(t, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
	return c;
}
/** Reduz pela metade até ficar perto do alvo: a redução de uma vez só (ex.: 1024 → 24) serrilha e perde o desenho. */
function halved(src, tw, th) {
	let cur = src, w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
	while (w / 2 >= tw && h / 2 >= th) {
		const c = document.createElement('canvas');
		c.width = Math.max(1, Math.round(w / 2));
		c.height = Math.max(1, Math.round(h / 2));
		const cx = c.getContext('2d');
		cx.imageSmoothingQuality = 'high';
		cx.drawImage(cur, 0, 0, c.width, c.height);
		cur = c;
		w = c.width;
		h = c.height;
	}
	return cur;
}

/**
 * Desenha a imagem no tamanho do jogo (cabe inteira, centralizada, sem esticar). `magenta`: o fundo do BMP do jogo
 * volta a ser transparente antes de redimensionar. `trim` (imagem de fora, #926): corta a borda vazia antes, para o desenho
 * ocupar o quadro; imagem grande é reduzida aos poucos, com qualidade.
 */
export function fit(img, size, { magenta = false, smooth = true, trim = false } = {}) {
	const c = document.createElement('canvas');
	c.width = size.w;
	c.height = size.h;
	const ctx = c.getContext('2d', { willReadFrequently: true });
	let src = img;
	if (magenta) {
		const t = document.createElement('canvas');
		t.width = img.naturalWidth || img.width;
		t.height = img.naturalHeight || img.height;
		const tc = t.getContext('2d', { willReadFrequently: true });
		tc.drawImage(img, 0, 0);
		keyMagenta(tc, t.width, t.height);
		src = t;
	}
	if (trim) src = trimmed(src);
	let sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
	if (smooth && (sw > size.w * 2 || sh > size.h * 2)) {
		const k0 = Math.min(size.w / sw, size.h / sh);
		src = halved(src, Math.ceil(sw * k0), Math.ceil(sh * k0));
		sw = src.width;
		sh = src.height;
	}
	const k = Math.min(size.w / sw, size.h / sh, sw <= size.w && sh <= size.h ? 1 : Infinity);
	const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
	ctx.imageSmoothingEnabled = smooth && k !== 1;
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(src, Math.floor((size.w - w) / 2), Math.floor((size.h - h) / 2), w, h);
	return c;
}

/** O fundo é o magenta dos BMPs do jogo? (imagem colada: não há extensão para dizer, #1169). Vale com 3 dos 4 cantos. */
export function magentaBack(img) {
	const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, c = document.createElement('canvas');
	c.width = c.height = 2;
	const x = c.getContext('2d', { willReadFrequently: true });
	[[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]].forEach(([a, b], i) => x.drawImage(img, a, b, 1, 1, i % 2, i >> 1, 1, 1));
	const d = x.getImageData(0, 0, 2, 2).data;
	return [0, 4, 8, 12].filter(i => d[i] > 240 && d[i + 1] < 16 && d[i + 2] > 240 && d[i + 3] > 240).length >= 3;
}

/** Canvas → BMP 24 bits. `bg`: cor por baixo dos pixels transparentes ([255,0,255] no ícone, branco na arte). */
export function bmp24(canvas, bg = [255, 255, 255]) {
	const w = canvas.width, h = canvas.height;
	const px = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
	const row = Math.ceil((w * 3) / 4) * 4;
	const size = 54 + row * h;
	const out = new Uint8Array(size);
	const v = new DataView(out.buffer);
	out[0] = 0x42;
	out[1] = 0x4d;
	v.setUint32(2, size, true);
	v.setUint32(10, 54, true);
	v.setUint32(14, 40, true);
	v.setInt32(18, w, true);
	v.setInt32(22, h, true);
	v.setUint16(26, 1, true);
	v.setUint16(28, 24, true);
	v.setUint32(34, row * h, true);
	for (let y = 0; y < h; y++) {
		const dst = 54 + (h - 1 - y) * row;
		for (let x = 0; x < w; x++) {
			const i = (y * w + x) * 4, a = px[i + 3] / 255;
			// ícone: pixel quase transparente vira o magenta inteiro (o jogo recorta só o magenta exato)
			const keep = bg[0] === 255 && bg[1] === 0 && bg[2] === 255 ? (a >= 0.5 ? 1 : 0) : a;
			const mix = (c, b) => Math.round(c * keep + b * (1 - keep));
			out[dst + x * 3] = mix(px[i + 2], bg[2]);
			out[dst + x * 3 + 1] = mix(px[i + 1], bg[1]);
			out[dst + x * 3 + 2] = mix(px[i], bg[0]);
		}
	}
	return out;
}

/**
 * Sprite no chão a partir do ícone: SPR 2.0, um quadro indexado. Até 255 cores; acima disso, as mais usadas (cores
 * agrupadas em 5 bits por canal) e cada pixel na mais perto. Transparente/magenta = índice 0.
 */
export function sprFromIcon(canvas) {
	const w = canvas.width, h = canvas.height;
	const px = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
	const n = w * h;
	const key = i => (px[i] << 16) | (px[i + 1] << 8) | px[i + 2];
	const clear = i => px[i + 3] < 128 || (px[i] > 240 && px[i + 1] < 16 && px[i + 2] > 240);
	const count = new Map();
	for (let p = 0; p < n; p++) {
		const i = p * 4;
		if (!clear(i)) count.set(key(i), (count.get(key(i)) || 0) + 1);
	}
	let palette = [...count.keys()];
	if (palette.length > 255) {
		const buckets = new Map();
		for (const [c, k] of count) {
			const b = ((c >> 19) << 10) | (((c >> 11) & 31) << 5) | ((c >> 3) & 31);
			const cur = buckets.get(b) || { n: 0, r: 0, g: 0, bl: 0 };
			cur.n += k;
			cur.r += (c >> 16) * k;
			cur.g += ((c >> 8) & 255) * k;
			cur.bl += (c & 255) * k;
			buckets.set(b, cur);
		}
		palette = [...buckets.values()].sort((a, b) => b.n - a.n).slice(0, 255)
			.map(b => (Math.round(b.r / b.n) << 16) | (Math.round(b.g / b.n) << 8) | Math.round(b.bl / b.n));
	}
	const index = new Map(palette.map((c, i) => [c, i + 1]));
	const nearest = c => {
		if (index.has(c)) return index.get(c);
		let best = 1, dist = Infinity;
		const r = c >> 16, g = (c >> 8) & 255, b = c & 255;
		palette.forEach((p, i) => {
			const d = (r - (p >> 16)) ** 2 + (g - ((p >> 8) & 255)) ** 2 + (b - (p & 255)) ** 2;
			if (d < dist) {
				dist = d;
				best = i + 1;
			}
		});
		index.set(c, best);
		return best;
	};
	const out = new Uint8Array(4 + 8 + n + 1024);
	out.set([0x53, 0x50, 0x00, 0x02]);   // "SP", versão 2.0 (sem compressão)
	const v = new DataView(out.buffer);
	v.setUint16(4, 1, true);   // quadros indexados
	v.setUint16(6, 0, true);   // quadros RGBA
	v.setUint16(8, w, true);
	v.setUint16(10, h, true);
	for (let p = 0; p < n; p++) out[12 + p] = clear(p * 4) ? 0 : nearest(key(p * 4));
	const pal = 12 + n;
	out.set([255, 0, 255, 0], pal);
	palette.forEach((c, i) => out.set([c >> 16, (c >> 8) & 255, c & 255, 0], pal + 4 + i * 4));
	return out;
}

/** Bytes → base64 (pedaços, sem estourar a pilha). */
export function b64(bytes) {
	let s = '';
	for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
	return btoa(s);
}
export function fromB64(text) {
	const s = atob(text);
	const out = new Uint8Array(s.length);
	for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
	return out;
}
/** Imagem do jogo (ícone, arte, ilustração de carta) como ela é, em PNG e com o fundo magenta transparente (#1859): { blob, w, h } ou null se não existe. */
export async function gamePng(path) {
	const bytes = await fetchBytes(path);
	if (!bytes) return null;
	const img = await loadImage(bytes), w = img.naturalWidth, h = img.naturalHeight;
	const blob = await new Promise(done => fit(img, { w, h }, { magenta: true }).toBlob(done, 'image/png'));
	return blob && { blob, w, h };
}
/** Canvas → data URL para mostrar na janela. */
export const preview = canvas => canvas.toDataURL('image/png');

export default { ICON, ART, assetUrl, fetchBytes, loadImage, fit, magentaBack, bmp24, sprFromIcon, b64, fromB64, preview, gamePng };
