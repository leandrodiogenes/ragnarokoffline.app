/**
 * Renderer/Ambiente/Grama.js — a grama do chão (#1907): onde nasce, e o desenho.
 *
 * O mapa inteiro teria centenas de milhares de tufos; só existe a grama dos blocos (8×8 células) em volta do personagem. Cada bloco é plantado uma vez,
 * alguns por quadro (`planta` respeita um tempo), cresce em meio segundo e sai da memória quando fica longe. Ao chegar (mapa novo ou teleporte no
 * mesmo mapa) vem tudo de uma vez e já crescido. A mesma célula dá sempre os mesmos tufos.
 * Nasce só onde a textura do chão é de grama (gramas.js) e o ponto dela é verde de verdade, em manchas, com flores.
 */
import { buf, attr, solta, liga, poe, alvo } from './GL.js';
import { temGrama } from './gramas.js';

const lim = (v, a, b) => Math.min(Math.max(v, a), b), passo = (x, a, b) => lim((x - a) / (b - a), 0, 1);
const rd = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
const manchas = (x, y) => { const v = (a, b) => rd(a * 3.1 + b * 57.7, 5), i = Math.floor(x), j = Math.floor(y), s = t => t * t * (3 - 2 * t), a = s(x - i), b = s(y - j); return (v(i, j) * (1 - a) + v(i + 1, j) * a) * (1 - b) + (v(i, j + 1) * (1 - a) + v(i + 1, j + 1) * a) * b; };
const PERTO = 72, LONGE = 96, CAMPOS = 10;

/** Seis desenhos: quatro tufos e duas flores. R é a luz da pincelada, G o tom de cada folha, B marca a pétala. Com o contorno de cada um por andar. */
function folhas(gl) {
	const T = 192, c = document.createElement('canvas');
	c.width = T * 6; c.height = T;
	const g = c.getContext('2d', { willReadFrequently: true });
	let s = 7;
	const r = () => (s = s * 16807 % 2147483647) / 2147483647;
	const folha = (x, lado, alto, larg, cor, id) => {
		const px = x + lado, py = T - alto, mx = x + lado * .15, my = T - alto * .62;
		for (const [a, b, l0, l1] of [[-1, 0, .55, .8], [0, 1, .85, 1.1]]) {
			g.beginPath(); g.moveTo(x + a * larg, T); g.quadraticCurveTo(mx + a * larg * .8, my, px, py); g.quadraticCurveTo(mx + b * larg * .8, my, x + b * larg, T); g.closePath();
			const k = g.createLinearGradient(0, T, 0, py), v = f => `rgb(${Math.min(255, cor * f * 255 | 0)},${id * 255 | 0},0)`;
			k.addColorStop(0, v(l0 * .45)); k.addColorStop(.5, v(l0)); k.addColorStop(1, v(l1)); g.fillStyle = k; g.fill();
		}
	};
	for (let d = 0; d < 6; d++) {
		g.save(); g.beginPath(); g.rect(d * T, 0, T, T); g.clip(); g.translate(d * T, 0);
		const flor = d > 3, n = flor ? 7 : [15, 11, 19, 9][d], alto = flor ? .42 : [.95, .8, .6, .97][d], l = [];
		for (let i = 0; i < n; i++) l.push([T * (.5 + (r() - .5) * .46), (r() - .5) * T * (flor ? .5 : [.7, .8, .8, .5][d]), T * alto * (.5 + r() * .5), T * (.02 + r() * .022), .62 + r() * .38, r()]);
		l.sort((a, b) => b[2] - a[2]).forEach(q => folha(...q));
		if (flor) for (let i = 0; i < (d === 4 ? 3 : 5); i++) {
			const x0 = T * (.5 + (r() - .5) * .2), x1 = T * (.2 + .6 * r()), y1 = T * (.14 + r() * .36), R = T * (d === 4 ? .068 : .042);
			g.strokeStyle = `rgb(150,${r() * 255 | 0},0)`; g.lineWidth = 3.4; g.beginPath(); g.moveTo(x0, T); g.quadraticCurveTo(x0, T * .6, x1, y1); g.stroke();
			for (let k = 0; k < 5; k++) { const a = k * 1.2566 + r() * .3; g.fillStyle = `rgb(${200 + 55 * Math.sin(a + 4) | 0},0,255)`; g.beginPath(); g.ellipse(x1 + Math.cos(a) * R * .72, y1 + Math.sin(a) * R * .6, R * .66, R * .52, a, 0, 7); g.fill(); }
			g.fillStyle = 'rgb(120,0,255)'; g.beginPath(); g.arc(x1, y1, R * .34, 0, 7); g.fill();
		}
		g.restore();
	}
	const px = g.getImageData(0, 0, T * 6, T).data, larg = new Float32Array(48), topo = new Float32Array(6), folga = 4;
	for (let d = 0; d < 6; d++) {
		const lin = [];
		let alto = T;
		for (let y = 0; y < T; y++) { let a = T, b = -1; for (let x = 0; x < T; x++) if (px[(y * T * 6 + d * T + x) * 4 + 3] > 36) { if (x < a) a = x; b = x; } lin.push([a, b]); if (b >= 0 && y < alto) alto = y; }
		topo[d] = Math.min(1, (T - alto + folga) / T);
		const andar = k => { let a = T, b = 0; for (let y = Math.max(0, Math.floor(T - T * topo[d] * (k + 1) / 3) - 1); y < Math.min(T, T - T * topo[d] * k / 3 + 1); y++) { a = Math.min(a, lin[y][0]); b = Math.max(b, lin[y][1]); } return [a, b]; }, A = [0, 1, 2].map(andar);
		for (let k = 0; k < 4; k++) { const v = [A[k - 1], A[k]].filter(Boolean); larg[(d * 4 + k) * 2] = Math.max(.01, (Math.min(...v.map(q => q[0])) - folga) / T) - .5; larg[(d * 4 + k) * 2 + 1] = Math.min(.99, (Math.max(...v.map(q => q[1])) + folga) / T) - .5; }
	}
	const t = gl.createTexture();
	gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
	for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAX_LEVEL, 4]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
	gl.generateMipmap(gl.TEXTURE_2D);
	return { t, larg, topo };
}
/** 0 a 1: quanto aquele ponto da textura é verde */
const verdeDe = (r, g, b) => { r = Math.max(r, 1); b = Math.max(b, 1); return Math.max(passo(g / r, 1.15, 1.25), passo(g / r, .97, 1.01) * passo(g / b, 1.8, 1.95)); };

export default class Grama {
	constructor(gl) {
		this.gl = gl;
		this.desenho = folhas(gl);
		// cada carta tem 3 andares, para a folha entortar em curva: 24 cantos, 18 triângulos
		this.carta = buf(gl, Float32Array.from([0, 1, 2].flatMap(c => [0, 1, 2, 3].flatMap(k => [0, k, c, 1, k, c]))));
		this.indices = gl.createBuffer();
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indices);
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Uint8Array.from([0, 1, 2].flatMap(c => [0, 1, 2].flatMap(k => { const i = c * 8 + k * 2; return [i, i + 1, i + 3, i, i + 3, i + 2]; }))), gl.STATIC_DRAW);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
		this.blocos = new Map(); this.mapa = null; this.verde = null; this.tem = []; this.alguma = false; this.tufos = 0; this.chave = '';
	}
	entra(mapa) { this.limpa(); this.onde = null; this.mapa = mapa; this.verde = null; this.tem = mapa.textureNames.map(temGrama); this.alguma = this.tem.some(Boolean); }
	/**
	 * O verde de cada ponto do chão, lido do atlas que o client já montou (os arquivos soltos são liberados assim que entram nele). Um quarto do tamanho,
	 * uma vez por mapa, enquanto a tela de carregamento ainda cobre tudo. Muda o framebuffer: quem chama volta ao da tela. Devolve se leu.
	 */
	le(p, quad, atlas, w, h) {
		if (this.verde || !this.alguma || !atlas) return false;
		const gl = this.gl, a = alvo(gl, w, h), px = new Uint8Array(w * h * 4);
		gl.bindFramebuffer(gl.FRAMEBUFFER, a.f); gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
		gl.useProgram(p.p); poe(gl, p, { uTex: 0 }); liga(gl, 0, atlas);
		attr(gl, p, quad, [['aQ', 2, 0]], 2); gl.drawArrays(gl.TRIANGLES, 0, 6); solta(gl);
		gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
		gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
		a.solta();
		const v = new Uint8Array(w * h);
		for (let i = 0; i < v.length; i++) v[i] = verdeDe(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) * 255;
		this.verde = { v, w, h };
		return true;
	}
	/** Quanto o meio desta célula do chão é verde, de 0 a 1 (1 enquanto o verde ainda não foi lido). */
	verdeEm(x, y) {
		const m = this.mapa, V = this.verde, i = (x + y * (m?.width || 0)) * 8;
		if (!V) return 1;
		const a = m.cellAtlas, u = (a[i] + a[i + 6]) / 2, v = (a[i + 1] + a[i + 7]) / 2;
		return V.v[lim(v * V.h | 0, 0, V.h - 1) * V.w + lim(u * V.w | 0, 0, V.w - 1)] / 255;
	}
	/** Para conferir a lista (gramas.js): cada textura do mapa com quantas células a usam, quanto dela é verde e se ganha grama. */
	texturas() {
		const m = this.mapa, V = this.verde, r = m.textureNames.map(n => ({ nome: new TextDecoder('euc-kr').decode(Uint8Array.from(n, c => c.charCodeAt(0))), celulas: 0, verde: 0, grama: temGrama(n) }));
		for (let i = 0; i < m.cellTexture.length; i++) {
			const t = r[m.cellTexture[i]], a = m.cellAtlas;
			if (!t) continue;
			t.celulas++;
			let g = 0;
			for (let k = 0; k < 16; k++) { const fx = (k % 4 + .5) / 4, fy = ((k >> 2) + .5) / 4, u = a[i * 8] * (1 - fx) + a[i * 8 + 2] * fx, v = a[i * 8 + 1] * (1 - fy) + a[i * 8 + 5] * fy; g += V ? V.v[(v * V.h | 0) * V.w + (u * V.w | 0)] / 4080 : 0; }
			t.verde += g;
		}
		return r.filter(t => t.celulas).map(t => ({ ...t, verde: +(t.verde / t.celulas).toFixed(2) })).sort((a, b) => b.celulas - a.celulas);
	}
	sai() { this.limpa(); this.mapa = null; this.verde = null; }
	limpa() { for (const b of this.blocos.values()) if (b.b) this.gl.deleteBuffer(b.b); this.blocos.clear(); }
	temAlguma() { return Boolean(this.verde); }
	/** Planta os blocos que faltam perto de (x, z), do mais perto ao mais longe, por até `ms`. Chegada (mapa novo ou pulo): todos, sem crescer na frente de ninguém. */
	planta(x, z, t, O, ms) {
		if (!this.mapa || !this.temAlguma() || !O.qtd) return;
		const chegou = !this.onde || Math.abs(x - this.onde[0]) + Math.abs(z - this.onde[1]) > 12;   // pulou mais do que se anda num quadro
		this.onde = [x, z];
		const chave = `${O.qtd}/${O.flor}`;
		if (chave !== this.chave) { this.limpa(); this.chave = chave; }
		const m = this.mapa, fim = performance.now() + ms, bx = Math.floor(x / 8), bz = Math.floor(z / 8), R = PERTO / 8, falta = [];
		for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
			const a = bx + i, b = bz + j;
			if (a < 0 || b < 0 || a * 4 >= m.width || b * 4 >= m.height || this.blocos.has(a + b * 1000)) continue;
			falta.push([a, b, i * i + j * j]);
		}
		if (falta.length) {
			falta.sort((p, q) => p[2] - q[2]);
			for (const [a, b] of falta) { this.blocos.set(a + b * 1000, this.bloco(a, b, O, chegou ? t - 9 : t)); if (!chegou && performance.now() > fim) break; }
		}
		for (const [k, b] of this.blocos) if (Math.abs(b.x - x) > LONGE || Math.abs(b.z - z) > LONGE) { if (b.b) this.gl.deleteBuffer(b.b); this.blocos.delete(k); }
	}
	bloco(bx, bz, O, t) {
		const m = this.mapa, V = this.verde, d = [], por = Math.round(O.qtd * .5) + 1, agua = m.water()?.level;
		let lo = Infinity, hi = -Infinity;
		for (let y = bz * 4; y < Math.min(bz * 4 + 4, m.height); y++) for (let x = bx * 4; x < Math.min(bx * 4 + 4, m.width); x++) {
			const i = x + y * m.width;
			if (!this.tem[m.cellTexture[i]]) continue;
			const a = m.cellAtlas.subarray(i * 8, i * 8 + 8), h = m.cellHeights.subarray(i * 4, i * 4 + 4), l = m.cellLight.subarray(i * 4, i * 4 + 4);
			if (Math.max(...h) - Math.min(...h) > 3.2 || (agua !== undefined && Math.max(...h) > agua - .15)) continue;
			const q = (k, fx, fy) => (a[k] * (1 - fx) + a[k + 2] * fx) * (1 - fy) + (a[k + 4] * (1 - fx) + a[k + 6] * fx) * fy;
			for (let k = 0; k < por; k++) {
				const fx = rd(i, k * 2), fy = rd(i, k * 2 + 1), gx = (x + fx) * 2, gz = (y + fy) * 2, u = q(0, fx, fy), v = q(1, fx, fy);
				const g = V.v[lim(v * V.h | 0, 0, V.h - 1) * V.w + lim(u * V.w | 0, 0, V.w - 1)] / 255;
				if (g < .5) continue;
				const c = manchas(gx * .11, gz * .11), r = rd(i, k + 301), r2 = rd(i, k + 777);
				if (r > .35 + c * 1.1) continue;
				let tam = (.42 + .75 * c) * (.6 + .65 * r2) * (.6 + .4 * g), des = r2 * 4 | 0;
				if (rd(i, k + 555) < O.flor / 100 * .2 * passo(manchas(gx * .17 + 40, gz * .17), .45, .8)) { des = 4 + (r2 > .5 ? 1 : 0); tam = Math.max(tam, .72); }
				const gy = (h[0] * (1 - fx) + h[1] * fx) * (1 - fy) + (h[2] * (1 - fx) + h[3] * fx) * fy;
				lo = Math.min(lo, gy); hi = Math.max(hi, gy);
				d.push(gx, gy, gz, rd(i, k + 97), u, v, l[0] + (l[2] - l[0]) * fx, l[1] + (l[3] - l[1]) * fy, tam, des);
			}
		}
		const n = d.length / CAMPOS;
		return { x: bx * 8 + 4, z: bz * 8 + 4, y: n ? (lo + hi) / 2 : 0, r: n ? (hi - lo) / 2 : 0, n, nasceu: t, b: n ? buf(this.gl, new Float32Array(d)) : null };
	}
	/** `ve(x, y, z, rx, ry)`: aparece na tela? `vivos`: [x, z, raio, força], quem abre a grama; `loot`: [x, z, raio]. */
	pinta(p, U, O, { mv, ve, vivos, loot, t, tex }) {
		const gl = this.gl;
		this.tufos = 0;
		const vis = [];
		for (const b of this.blocos.values()) if (b.n && ve(b.x, b.y, b.z, 7.5, 7.5 + b.r)) vis.push(b);
		if (!vis.length) return;
		// da frente para o fundo: o que já está coberto nem chega a ser pintado
		for (const b of vis) b.f = mv[2] * b.x + mv[10] * b.z;
		vis.sort((a, b) => b.f - a.f);
		const q = new Float32Array(48), l = new Float32Array(36);
		vivos.slice(0, 12).forEach((v, k) => q.set(v, k * 4)); loot.slice(0, 12).forEach((v, k) => l.set(v, k * 3));
		const nv = Math.min(vivos.length, 12), nl = Math.min(loot.length, 12);
		// Com a tela suavizada do client (4 amostras) a borda da folha é meia-transparente sem precisar de ordem; num alvo sem isso, o corte é seco.
		const suave = gl.getParameter(gl.SAMPLES) > 1;
		gl.useProgram(p.p);
		poe(gl, p, U);
		poe(gl, p, { uAlt: O.alt / 100 * 1.15, uAbre: O.abre ? 1 : 0, uGente: q, uLoot: l, uLar: this.desenho.larg, uCume: this.desenho.topo, uNG: 0, uNLo: 0, uNasce: 1, uAtras: O.pes ? 0 : 3.2, uDuro: suave ? 0 : .5, uTex: 0, uLuz: 1, uFolhas: 2 });
		liga(gl, 2, this.desenho.t); liga(gl, 1, tex.lightmap); liga(gl, 0, tex.atlas);
		gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
		if (suave) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
		attr(gl, p, this.carta, [['aB', 3, 0]], 3);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indices);
		let perto = false, nasce = 1;
		for (const b of vis) {
			const n = vivos.some(v => Math.abs(v[0] - b.x) < 7.5 && Math.abs(v[1] - b.z) < 7.5) || loot.some(v => Math.abs(v[0] - b.x) < 7.5 && Math.abs(v[1] - b.z) < 7.5), k = Math.min(1, Math.max(.01, (t - b.nasceu) / .5));
			if (n !== perto) { perto = n; poe(gl, p, { uNG: n ? nv : 0, uNLo: n ? nl : 0 }); }
			if (k !== nasce) { nasce = k; poe(gl, p, { uNasce: k * (2 - k) }); }
			attr(gl, p, b.b, [['aI', 4, 0], ['aU', 4, 4], ['aX', 2, 8]], CAMPOS, 1);
			gl.drawElementsInstanced(gl.TRIANGLES, 54, gl.UNSIGNED_BYTE, 0, b.n);
			this.tufos += b.n;
		}
		gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
		solta(gl);
		liga(gl, 2, null); liga(gl, 1, null); liga(gl, 0, null);
		gl.enable(gl.BLEND);
	}
}
