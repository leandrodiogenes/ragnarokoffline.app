/**
 * Renderer/Ambiente/Balanco.js — o vento nas árvores e a luz da hora, lidos pelo Models.js e pelo Ground.js do client (#1907). Sem nada do Ambiente aqui
 * dentro, para o client poder importar sem ciclo.
 *
 *   Balanco.ligado, dir, forca, raj, fase, t     o vento deste quadro (Ambiente.js escreve)
 *   Balanco.altura, tam                          textura com a altura do chão e o tamanho do mapa: é dela que sai o quanto cada ponto balança
 *   Balanco.bind(gl, uniform) / lote(gl, folha) / solta()     chamados pelo Models.js em volta de cada desenho
 *   Balanco.boneco = [r, g, b]                   quanto a hora e o tempo fechado escurecem quem anda no mapa (Ground.getLighting)
 *   ehPlanta(arquivo)                            a textura é de árvore, arbusto ou flor (pasta 나무잡초꽃 do client, em bytes CP949)
 */
const Balanco = {
	ligado: false, dir: [1, 0], forca: 0, raj: 0, fase: 0, t: 0, altura: null, tam: [1, 1], boneco: null, _u: null, _v: 0,
	bind(gl, u) {
		this._u = u; this._v = 0;
		if (!u.uFolha) return;
		gl.uniform1f(u.uFolha, 0);
		if (!this.ligado || !this.altura) return;
		gl.uniform4f(u.uBal, this.dir[0], this.dir[1], this.forca, this.raj);
		gl.uniform2f(u.uBalT, this.fase, this.t);
		gl.uniform2f(u.uBalTam, this.tam[0], this.tam[1]);
		gl.uniform1i(u.uBalAlt, 5);
		gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.altura); gl.activeTexture(gl.TEXTURE0);
	},
	lote(gl, folha) {
		const u = this._u, v = folha && this.ligado && this.altura ? 1 : 0;
		if (!u?.uFolha || v === this._v) return;
		this._v = v;
		gl.uniform1f(u.uFolha, v);
	},
	solta() { this._u = null; },
};
const PASTA = '\u00b3\u00aa\u00b9\u00ab\u00c0\u00e2\u00c3\u00ca\u00b2\u00c9', TAIWAN = '\u00b4\u00eb\u00b8\u00b8_\u00b3\u00aa\u00b9\u00ab', DURO = /\u00b9\u00d9\u00c0\u00a7|\u00b5\u00ee\u00b0\u00c9|\u00c1\u00b6\u00b0\u00a2/;   // pedra, tronco cortado, pedaço
export const ehPlanta = nome => { const n = String(nome || ''); return (n.includes(PASTA) || n.includes(TAIWAN)) && !DURO.test(n); };
/** O mesmo balanço para qualquer shader que desenhe os modelos do mapa (a neve em cima deles também). */
export const GLSL = `
uniform float uFolha; uniform vec4 uBal; uniform vec2 uBalT, uBalTam; uniform sampler2D uBalAlt;
float balH(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float balN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(balH(i), balH(i+vec2(1,0)), f.x), mix(balH(i+vec2(0,1)), balH(i+vec2(1,1)), f.x), f.y); }
vec3 balanca(vec3 p){
	if (uFolha < .5) return p;
	vec2 c = clamp(p.xz, vec2(0.), uBalTam - .01) * .5, f = fract(c); vec4 h = texelFetch(uBalAlt, ivec2(c), 0);
	float alto = max(mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y) - p.y, 0.), k = pow(min(alto / 14., 1.), 1.6);
	vec2 a = p.xz * .6, q = vec2(dot(a, uBal.xy) - uBalT.x, dot(a, vec2(-uBal.y, uBal.x)));
	float g = smoothstep(.42, .78, balN(q * vec2(.13, .05)) * .7 + balN(q * vec2(.31, .12) + 9.) * .3) * uBal.w;
	vec2 d = uBal.xy * (.25 + 1.5 * g) * uBal.z + vec2(sin(uBalT.y * 1.7 + p.x * .8 + p.y), cos(uBalT.y * 1.4 + p.z * .8)) * (.1 + .22 * g) * uBal.z;
	return vec3(p.x + d.x * k, p.y, p.z + d.y * k);
}`;
export default Balanco;
