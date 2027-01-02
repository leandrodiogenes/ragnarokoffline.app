/**
 * Renderer/Ambiente/GL.js — as peças de WebGL do Ambiente (#1907, #1908): programas, alvos e os shaders. Vieram da prévia aprovada
 * (ro-source/docs/ambiente/modelo.html), com uma diferença: o chão e as casas continuam sendo os do client, e o que é nosso entra por cima.
 *
 * O filme do chão sai como (soma, conta): blendFunc(ONE, SRC_ALPHA) faz chão = soma + chão × conta. Assim uma passada só escurece o molhado, põe a
 * poça, a neve, a sombra da nuvem e a luz dos lampiões, sem trocar o shader do chão.
 */
import { GLSL as BALANCO } from './Balanco.js';

const NL = 16;
const FS = '#version 300 es\nprecision highp float; precision highp int;';
const COMUM = `
uniform mat4 uMV, uP;
uniform float uT, uForca, uRaj, uFase, uMolha, uNeve, uChuva, uRaio, uNevoa, uNuv, uPoca, uPlano; uniform vec2 uDir, uTam, uFaixa; uniform vec3 uFundo, uDia, uCorNev, uFoco, uBase, uFogCor, uFog;
uniform int uNL; uniform vec4 uLamp[${NL}]; uniform vec3 uLC[${NL}]; uniform sampler2D uTopo, uPisa, uAltura;
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float ruido(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float rajada(vec2 p){ vec2 q = vec2(dot(p, uDir) - uFase, dot(p, vec2(-uDir.y, uDir.x))); float n = ruido(q * vec2(.13, .05)) * .7 + ruido(q * vec2(.31, .12) + 9.) * .3; return smoothstep(.42, .78, n) * uRaj; }
float topoY(vec2 p){ vec2 t = textureLod(uTopo, p / uTam, 0.).rg; return mix(uFaixa.x, uFaixa.y, (t.r * 65280. + t.g * 255.) / 65535.); }
float chaoY(vec2 p){ p = clamp(p, vec2(0.), uTam - .01) * .5; vec2 f = fract(p); vec4 h = texelFetch(uAltura, ivec2(p), 0); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
float aberto(vec3 w){ float s = 0.; for (int i = 0; i < 5; i++) { float a = float(i) * 2.51, r = .22 * float(i); s += step(w.y - .9, topoY(w.xz + vec2(cos(a), sin(a)) * r)); } return s * .2; }
vec3 luzes(vec3 w){ vec3 c = vec3(0.); for (int i = 0; i < uNL; i++) { vec3 d = w - uLamp[i].xyz; float f = max(1. - dot(d, d) / (uLamp[i].w * uLamp[i].w), 0.); c += uLC[i] * f * f; } return c; }
float solAqui(vec2 p){ return uNuv > 0. ? 1. - uNuv * smoothstep(.44, .64, ruido((p - uDir * uFase * .4) * .05) * .75 + ruido((p - uDir * uFase * .4) * .13) * .25) : 1.; }
float bruma(vec3 w){ if (uNevoa <= 0.) return 0.; float n = ruido(w.xz * .08 - uDir * uFase * .04) * .6 + ruido(w.xz * .23 - uDir * uFase * .09) * .4; return clamp(uNevoa * smoothstep(-9., 1., w.y - uFoco.y) * (.25 + 1.1 * n), 0., .9); }
float longe(float d){ return uFog.z > 0. ? clamp((d - uFog.x) / max(uFog.y - uFog.x, .0001), 0., 1.) : 0.; }`;
const V = `${FS}${COMUM}`, F = `${FS}${COMUM} out vec4 o;`;
const ANEIS = `vec2 aneis(vec2 p, float q){ vec2 n = vec2(0.); for (int k = 0; k < 3; k++) { vec2 s = p * 1.25 + float(k) * vec2(3.71, 1.93), i = floor(s), f = s - i - .5; float t = uT * 1.25 + h2(i + float(k) * 17.) * 9., c = floor(t); t -= c;
	vec2 d = f - (vec2(h2(i + c * 1.31), h2(i + c * 2.73 + 5.)) * .5 - .25); float l = length(d), r = t * .42; n += d / max(l, .02) * sin((l - r) * 42.) * smoothstep(.1, 0., abs(l - r)) * (1. - t) * (1. - t) * step(h2(i + c * 3.17), q); } return n; }`;
const VOLTA = `uniform vec2 uCaixa; vec2 volta(vec2 b){ return b + uCaixa * floor((uFoco.xz - b) / uCaixa + .5); } bool fora(vec2 p){ return p.x < 1. || p.y < 1. || p.x > uTam.x - 1. || p.y > uTam.y - 1.; }`;

const FONTES = {
	filme: [`${V} in vec3 aPos; in vec2 aUv, aLu; in float aReto; out vec2 vUv, vLu; out vec3 vW; out float vReto; void main(){ gl_Position = uP * (uMV * vec4(aPos, 1.)); vReto = aReto; vUv = aUv; vLu = aLu; vW = aPos; }`,
		`${F} in vec2 vUv, vLu; in vec3 vW; in float vReto; uniform sampler2D uTex, uLuz, uRefP; uniform float uTemRef; ${ANEIS}
void main(){
	vec3 lz = luzes(vW), soma = vec3(0.); float conta = solAqui(vW.xz), plano = smoothstep(.84, .97, vReto), ab = uMolha + uNeve > 0. ? aberto(vW) : 0., m = uMolha * ab;
	vec4 l = texture(uLuz, vLu); conta *= mix(1., .58, m * mix(.5, 1., plano)); float poca = 0.;
	if (m * uPoca * plano > .01) {
		poca = smoothstep(.56, .64, ruido(vW.xz * .2) * .62 + ruido(vW.xz * .55 + 7.) * .38 + .1 * (m - 1.)) * m * uPoca * plano;
		if (poca > .005) {
			vec2 n = uChuva > 0. ? aneis(vW.xz, uChuva) : vec2(0.); n += (vec2(ruido(vW.xz * 2.2 + uT * .9), ruido(vW.xz * 2.2 - uT * .8 + 20.)) - .5) * (.1 + .3 * uForca);
			vec3 b = uFundo * (.7 + .25 * ruido(vW.xz * .13 + n * 1.5)) + luzes(vW + vec3(n.x, 0., n.y) * 2.) * .35;
			if (uTemRef > 0.) {
				// O reflexo é desenhado uma vez, no plano uPlano; a câmera vê o mapa quase em paralelo, então o de outra altura é a mesma imagem deslocada.
				vec4 q = uP * uMV * vec4(vW.x, 2. * uPlano - vW.y, vW.z, 1.); vec2 uv = q.xy / q.w * .5 + .5 + n * vec2(.008, .014), fo = smoothstep(vec2(.03), vec2(0.), min(uv, 1. - uv));
				vec4 r = texture(uRefP, clamp(uv, .002, .998)); float hy = mix(uFaixa.x, uFaixa.y, r.a), vale = r.a > .996 ? 1. : smoothstep(0., .006, r.a) * (1. - smoothstep(.1, .5, hy - vW.y));
				b = mix(b, r.rgb * .92, vale * (1. - max(fo.x, fo.y)));
			}
			b += vec3(max(n.x + n.y, 0.)) * (uFundo + .1) * .9; conta *= (1. - .45 * poca) * (1. - .68 * poca); soma += b * .68 * poca;
		}
	}
	if (uNL > 0) soma += texture(uTex, vUv).rgb * lz * mix(.35, 1., l.a) * (1. - .6 * poca);
	if (uNeve > 0.) { vec2 e = vec2(1.2 / 2048., 0.), u = vW.xz / uTam; float pis = texture(uPisa, u).r, q = ruido(vW.xz * .5) * .6 + ruido(vW.xz * 1.9) * .4, cob = smoothstep(0., .3, uNeve * 1.45 * ab * mix(.35, 1., plano) - q); cob *= 1. - .6 * pis;
		float rel = (texture(uPisa, u + e).r - texture(uPisa, u - e).r) + (texture(uPisa, u + e.yx).r - texture(uPisa, u - e.yx).r);
		vec3 nv = vec3(.9, .94, 1.) * (.93 + .07 * ruido(vW.xz * 9.)) * (1. - .22 * pis) * (1. + .3 * clamp(rel, -1., 1.)) * min(uBase * l.a * 1.15 + .14, vec3(1.)) * uDia * solAqui(vW.xz) + lz * .6; conta *= 1. - cob; soma = mix(soma, nv, cob); }
	soma += uRaio * vec3(.5, .55, .7) * .5; float br = bruma(vW); conta *= 1. - br; soma = mix(soma, uCorNev, br);
	float g = longe(gl_FragCoord.z / gl_FragCoord.w); o = vec4(soma * (1. - g), mix(conta, 1., g)); }`],
	// neve e molhado em cima das casas e das árvores
	telhado: [`${V}${BALANCO} in vec3 aPosition; in vec2 aTextureCoord; out vec2 vUv; out vec3 vW; void main(){ vW = aPosition; vUv = aTextureCoord; gl_Position = uP * uMV * vec4(balanca(aPosition), 1.); }`,
		`${F} in vec2 vUv; in vec3 vW; uniform float uFolha; uniform vec4 uEu; uniform vec2 uRes; uniform sampler2D uTex; void main(){ vec4 t = texture(uTex, vUv); if (t.a < .5) discard;
	// a casa que o client deixa transparente na frente do personagem continua transparente
	float some = 0.; if (uEu.z > 0. && gl_FragCoord.w > uEu.w) some = uEu.z * (1. - smoothstep(.3, .55, length((gl_FragCoord.xy / uRes * 2. - 1. - uEu.xy) * vec2(uRes.x / uRes.y, 1.)))); vec3 N = normalize(cross(dFdx(vW), dFdy(vW))); float conta = 1. - .25 * uMolha; vec3 soma = vec3(0.);
	if (uNeve > 0.) { float a = step(vW.y - 1.3, topoY(vW.xz)), q = ruido(vW.xz * .9 + vW.y) * .6 + ruido(vW.xz * 2.7) * .4, lum = dot(t.rgb, vec3(.35, .5, .15)), c = smoothstep(0., .45, uNeve * 1.15 * a * smoothstep(.35, .85, abs(N.y)) - q) * mix(.9, .62, uFolha); conta *= 1. - c; soma = vec3(.84, .89, .96) * mix(.78, 1.06, smoothstep(.12, .5, lum)) * uDia * c; }
	float g = max(longe(gl_FragCoord.z / gl_FragCoord.w), some); o = vec4(soma * (1. - g), mix(conta, 1., g)); }`],
	// as casas e as árvores de cabeça para baixo, para as poças; o alfa guarda a altura (1 = personagem)
	espelho: [`${V}${BALANCO} in vec3 aPosition; in vec2 aTextureCoord; out vec2 vUv; out vec3 vW; void main(){ vW = aPosition; vUv = aTextureCoord; gl_Position = uP * uMV * vec4(balanca(aPosition), 1.); }`,
		`${F} in vec2 vUv; in vec3 vW; uniform sampler2D uTex; void main(){ if (vW.y > chaoY(vW.xz) + .12) discard; vec4 t = texture(uTex, vUv); if (t.a < .5) discard; o = vec4(t.rgb * uDia * .82, clamp((vW.y - uFaixa.x) / (uFaixa.y - uFaixa.x), .008, .99)); }`],
	topo: [`${FS} in vec3 aPosition; in vec2 aTextureCoord; uniform vec2 uTam, uFaixa; out vec2 vUv; out float vY; void main(){ float y = (aPosition.y - uFaixa.x) / (uFaixa.y - uFaixa.x); gl_Position = vec4(aPosition.xz / uTam * 2. - 1., y * 1.9 - .95, 1.); vUv = aTextureCoord; vY = y; }`,
		`${FS} in vec2 vUv; in float vY; uniform sampler2D uTex; uniform float uLiso; out vec4 o; void main(){ if (uLiso < .5 && texture(uTex, vUv).a < .5) discard; float v = clamp(vY, 0., 1.) * 65535., r = floor(v / 256.); o = vec4(r / 255., (v - r * 256.) / 255., 0., 1.); }`],
	copia: [`${FS} in vec2 aQ; out vec2 vQ; void main(){ vQ = aQ; gl_Position = vec4(aQ * 2. - 1., 0., 1.); }`, `${FS} in vec2 vQ; uniform sampler2D uTex; out vec4 o; void main(){ o = textureLod(uTex, vQ, 2.); }`],
	pisa: [`${FS} in vec2 aQ; uniform vec4 uOnde; uniform vec2 uGiro; out vec2 vQ; void main(){ vQ = aQ * 2. - 1.; vec2 q = vQ * uOnde.zw; gl_Position = vec4(uOnde.xy + vec2(q.x * uGiro.x - q.y * uGiro.y, q.x * uGiro.y + q.y * uGiro.x), 0., 1.); }`,
		`${FS} in vec2 vQ; uniform float uCheio; out vec4 o; void main(){ o = vec4(uCheio > 0. ? uCheio : 1. - smoothstep(.45, 1., length(vQ))); }`],
	grama: [`${V}
in vec3 aB; in vec4 aI; in vec4 aU; in vec2 aX;    // aB: lado, andar, carta; aI: raiz e sorteio; aU: uv no chão e na luz; aX: tamanho, desenho
uniform vec2 uLar[24]; uniform float uCume[6]; uniform int uNG, uNLo; uniform float uAlt, uAbre, uNasce, uAtras; uniform vec4 uGente[12]; uniform vec3 uLoot[12]; uniform sampler2D uTex, uLuz;
out vec2 vT, vAr; out vec3 vChao, vLuz; out float vY, vR, vG, vNv;
void main(){
	int ds = int(aX.y + .5); vec2 lar = uLar[ds * 4 + int(aB.y + .5)]; float bx = mix(lar.x, lar.y, aB.x), r = aI.w, c = aB.z - 1., y = aB.y / 3. * uCume[ds], r2 = fract(r * 57.3 + aB.z * .37), alto = aX.x * uAlt * (.85 + .3 * r2) * uNasce, baixa = 1.;
	vec2 raiz = aI.xz + vec2(cos(r * 40. + c * 2.1), sin(r * 40. + c * 2.1)) * .33 * abs(c);
	for (int i = 0; i < uNLo; i++) if (uLoot[i].z > 0.) baixa = min(baixa, mix(.24, 1., smoothstep(uLoot[i].z * .45, uLoot[i].z, distance(raiz, uLoot[i].xy))));
	vNv = uNeve > 0. ? uNeve * step(aI.y - 1.2, topoY(aI.xz)) : 0.; alto *= baixa * (1. - .5 * vNv);
	float g = rajada(raiz);
	vec2 dobra = uDir * uForca * (.1 + .8 * g);
	dobra += vec2(sin(uT * (2.6 + 2. * r) + r * 40. + raiz.x * .7), cos(uT * (2.2 + 2. * r2) + r * 60. + raiz.y * .7)) * (uForca * (.07 + .13 * g) + uChuva * .05);
	dobra += vec2(cos(r * 90.), sin(r * 90.)) * .5 * vNv;
	vec2 sai = vec2(0.);
	for (int i = 0; i < uNG; i++) { vec4 q = uGente[i]; if (q.w <= 0.) continue; vec2 d = raiz - q.xy; float l = length(d); sai += d / max(l, .05) * q.w * (1. - smoothstep(.25, q.z, l)); if (q.w > .7) alto *= mix(.45, 1., smoothstep(q.z * .55, q.z * 1.2, l)); }
	dobra = mix(dobra, vec2(0.), clamp(length(sai), 0., 1.) * .6) + sai * 1.15 * uAbre;
	float m = length(dobra); dobra *= min(1., 1.25 / max(m, .01)); m = min(m, 1.25);
	vec3 pe = vec3(raiz.x, aI.y, raiz.y);
	vec4 o0 = uMV * vec4(pe, 1.), e = uMV * vec4(pe + vec3(dobra.x, 0., dobra.y) * y * y * alto, 1.);
	float giro = c * .3 + (r2 - .5) * .35; vec2 k = vec2((r2 > .5 ? -bx : bx) * 1.15 * aX.x * mix(.8, 1., baixa) * uNasce, y * alto * (1. - .18 * m * m));
	e.xy += vec2(k.x * cos(giro) - k.y * sin(giro), k.x * sin(giro) + k.y * cos(giro));
	gl_Position = uP * e;
	// profundidade do pé: o tufo cobre o que está atrás dele e não fura o morro. Só o que está bem na frente de alguém vai para trás, para não esconder os pés
	float fr = 0.; if (uAtras > 0.) for (int i = 0; i < uNG; i++) { if (uGente[i].w < .7) continue; vec4 q = uMV * vec4(uGente[i].x, aI.y, uGente[i].y, 1.); float dz = o0.z - q.z; fr = max(fr, (1. - smoothstep(.55, 1.25, abs(o0.x - q.x))) * step(-.4, dz) * (1. - smoothstep(2.4, 3.4, dz))); }
	vec4 b = uP * vec4(o0.xy, o0.z + .35 - uAtras * fr, 1.); gl_Position.z = b.z / b.w * gl_Position.w;
	vT = vec2((.5 + bx + aX.y) / 6., 1. - y); vY = y; vR = fract(r + c * .37); vG = g * min(uForca, 1.); vAr = vec2(bruma(pe), longe(-o0.z));
	if (vNv > .5 && aX.y > 3.5) gl_Position = vec4(2., 2., 2., 1.);
	vChao = textureLod(uTex, aU.xy, 1.).rgb; vec4 l = textureLod(uLuz, aU.zw, 0.);
	vLuz = (uBase * l.a + l.rgb * .8) * uDia * solAqui(raiz) + luzes(pe) + uRaio * vec3(.5, .55, .7);
}`, `${F}
in vec2 vT, vAr; in vec3 vChao, vLuz; in float vY, vR, vG, vNv; uniform sampler2D uFolhas; uniform float uDuro;
void main(){
	vec4 t = texture(uFolhas, vT); float a = clamp((t.a - .42) / max(fwidth(t.a), .001) + .5, 0., 1.); a *= smoothstep(0., .1, vY); if (a < max(.1, uDuro)) discard;
	vec3 rico = clamp(mix(vec3(dot(vChao, vec3(.3, .59, .11))), vChao, 1.25), 0., 1.), seu = mix(vec3(.25, .4, .14), vec3(.52, .64, .26), fract(vR * 5.3 + t.g));
	vec3 c = mix(rico, seu, .42) * (.8 + .35 * fract(vR * 17.1)) * mix(.42, 1.35, t.r) * mix(.7, 1.08, vY);
	c *= 1. - .22 * uMolha; c += vec3(.16, .17, .07) * vG * vY * t.r + vec3(.1, .12, .12) * uMolha * smoothstep(.75, 1., t.r) * vY;
	if (t.b > .5) { float q = fract(vR * 31.7); c = (q < .4 ? vec3(1., .98, .92) : q < .65 ? vec3(1., .84, .3) : q < .85 ? vec3(.82, .68, 1.) : vec3(1., .66, .76)) * mix(.62, 1.05, t.r); }
	c = mix(c, vec3(.92, .95, 1.) * mix(.75, 1.05, t.r), smoothstep(.25, .85, vY * .7 + vNv * .75 - .35) * step(.01, vNv));
	o = vec4(mix(mix(c * vLuz, uCorNev, vAr.x), uFogCor, vAr.y), uDuro > 0. ? 1. : a);
}`],
	gota: [`${V}${VOLTA} in vec2 aQ; in vec4 aS; uniform vec2 uRes; out vec2 vQ; out float vA;
void main(){
	float H = 24., v = 30. + 12. * aS.w, t = uT * v / H + aS.y * 7., c = floor(t); t -= c;
	vec2 cai = volta(vec2(h2(vec2(aS.x * 913., c)), h2(vec2(aS.z * 771., c + 3.))) * uCaixa), vt = uDir * uForca * 9.; if (fora(cai)) { gl_Position = vec4(2.); return; }
	float falta = (1. - t) * H, y = topoY(cai) - falta; vec3 p = vec3(cai - vt * falta / v, y).xzy, q = p - vec3(vt / v, 1.).xzy * (.7 + .9 * aS.w);
	vec4 a = uP * uMV * vec4(p, 1.), b = uP * uMV * vec4(q, 1.); vec2 d = normalize((b.xy / b.w - a.xy / a.w) * uRes + 1e-4), n = vec2(-d.y, d.x) / uRes * (1.1 + aS.w * .9) * uRes.y / 900.;
	gl_Position = mix(a, b, aQ.y); gl_Position.xy += n * (aQ.x * 2. - 1.) * gl_Position.w; vQ = aQ; vA = smoothstep(0., .12, t) * (.35 + .65 * aS.w); }`,
		`${F} in vec2 vQ; in float vA; void main(){ o = vec4(vec3(.72, .8, .9) * (uDia * .85 + .15) + uRaio, vA * (1. - vQ.y) * (1. - abs(vQ.x * 2. - 1.)) * .5); }`],
	respingo: [`${V}${VOLTA} in vec2 aQ; in vec4 aS; out vec2 vQ; out float vT, vR; out vec3 vL;
void main(){ float t = uT * 2.3 + aS.y * 9., c = floor(t); t -= c; vec2 p = volta(vec2(h2(vec2(aS.x * 517., c)), h2(vec2(aS.z * 633., c + 8.))) * uCaixa); if (t > .67 || fora(p)) { gl_Position = vec4(2.); return; } vec3 w = vec3(p, topoY(p)).xzy;
	vQ = vec2(aQ.x * 2. - 1., aQ.y * 1.4 - .4); vT = t; vR = aS.w; vec4 e = uMV * vec4(w, 1.); vec4 d = uP * vec4(e.xy, e.z + 1.1, 1.); e.xy += vQ * (.17 + .17 * aS.w); gl_Position = uP * e; gl_Position.z = d.z / d.w * gl_Position.w; vL = uDia * .9 + .12 + luzes(w) + uRaio; }`,
		`${F} in vec2 vQ; in float vT, vR; in vec3 vL; void main(){ float a = 0., t = vT * 1.5;
	for (int i = 0; i < 6; i++) { float g = float(i) * 1.047 + vR * 6., k = .7 + .5 * fract(vR * 13. + float(i) * .37); vec2 q = vec2(cos(g) * t * .8 * k, sin(g) * .3 * t * k + (1.9 * t - 2.3 * t * t) * k); a = max(a, smoothstep(.075, .02, length(vQ - q) / (1.1 - .5 * t))); }
	float l = length(vQ * vec2(1., 1.45)); a = max(a, smoothstep(.07, .0, abs(l - t * .85)) * .5); a = max(a, smoothstep(.09, 0., abs(vQ.x)) * smoothstep(.0, .1, vQ.y) * smoothstep(.75 * (1. - t), .0, vQ.y) * (1. - t)); o = vec4(vec3(.82, .9, .98) * vL, a * (1. - t) * .7); }`],
	vida: [`${V}${VOLTA} in vec2 aQ; in vec4 aS; uniform int uTipo; out vec2 vQ; out vec3 vCor; out float vA; flat out int vTp;
void main(){ vec4 s = aS; vec2 q = aQ * 2. - 1.; vec3 p; float tam; vA = 1.; vCor = vec3(1.); vTp = uTipo; vQ = q;
	if (uTipo < 2) { bool nv = uTipo == 0; float H = nv ? 18. : 9., v = nv ? 2.4 + 1.8 * s.w : 1.3 + .9 * s.w, t = uT * v / H + s.y * 5., c = floor(t); t -= c; vec2 cai = volta(vec2(h2(vec2(s.x * 913., c)), h2(vec2(s.z * 771., c + 3.))) * uCaixa); if (fora(cai)) { gl_Position = vec4(2.); return; } float f = (1. - t) * H;
		p = vec3(cai - uDir * uForca * f * (nv ? .9 : 1.6), topoY(cai) - f).xzy; p.xz += vec2(sin(uT * (1.1 + s.w) + s.x * 40.), cos(uT * (.9 + s.w) + s.z * 40.)) * (nv ? .35 : .9) * min(f, 1.); tam = nv ? .035 + .055 * s.w * s.w : .15 + .07 * s.w; vA = smoothstep(0., .1, t) * smoothstep(1., .97, t);
		if (!nv) { float g = uT * (1.5 + 2. * s.w) * (f > .1 ? 1. : 0.) + s.x * 30.; q.y *= .35 + .65 * abs(sin(g * .8)); q = mat2(cos(g), sin(g), -sin(g), cos(g)) * q; vCor = s.w < .4 ? vec3(.5, .62, .2) : s.w < .75 ? vec3(.8, .62, .2) : vec3(.72, .36, .16); }
	} else { vec2 b = volta(s.xz * uCaixa); if (fora(b)) { gl_Position = vec4(2.); return; } float k = uTipo == 3 ? 2.6 : 1.3; b += vec2(sin(uT * (.25 + .2 * s.w) + s.x * 50.) + .5 * sin(uT * .9 + s.y * 30.), cos(uT * (.22 + .2 * s.y) + s.z * 50.) + .5 * cos(uT * .8 + s.w * 30.)) * k;
		float ch = chaoY(b); p = vec3(b, ch - .7 - 1.5 * s.y - .35 * sin(uT * .9 + s.w * 40.)).xzy; if (topoY(b) < ch - 2.) vA = 0.;
		if (uTipo == 2) { tam = .34; vA *= pow(max(0., sin(uT * (.6 + .6 * s.w) + s.x * 60.)), 2.); vCor = vec3(.8, 1., .35); }
		else if (uTipo == 3) { tam = .2; q.x *= .45 + .55 * abs(sin(uT * 11. + s.x * 30.)); vCor = s.w < .4 ? vec3(1., .95, .6) : s.w < .7 ? vec3(.7, .82, 1.) : vec3(1., .7, .4); }
		else { p.y -= 2.5 * s.w; tam = .035; vA *= .5 + .5 * sin(uT * 1.3 + s.x * 40.); vCor = vec3(1., .95, .75); } }
	vec4 e = uMV * vec4(p, 1.); e.xy += q * tam; gl_Position = uP * e; if (uTipo == 0 || uTipo == 1 || uTipo == 3) vCor *= uDia * .9 + .1 + luzes(p) + uRaio; }`,
		`${F} in vec2 vQ; in vec3 vCor; in float vA; flat in int vTp; void main(){ float a, l = length(vQ); vec3 c = vCor;
	if (vTp == 1) a = smoothstep(.06, -.06, abs(vQ.y) - .55 * (1. - vQ.x * vQ.x)) * (1. - .35 * smoothstep(.1, 0., abs(vQ.y)));
	else if (vTp == 2) { a = exp(-l * l * 9.) * .7 + smoothstep(.16, .06, l); a *= 1. - smoothstep(.8, 1., l); }
	else if (vTp == 3) { vec2 q = vec2(abs(vQ.x), vQ.y); a = max(smoothstep(.5, .42, length((q - vec2(.5, .25)) * vec2(1., 1.2))), smoothstep(.34, .27, length(q - vec2(.38, -.42)))); float b = smoothstep(.1, .05, q.x) * smoothstep(.75, .65, abs(vQ.y)); c = mix(c, vec3(.12), b); a = max(a, b); }
	else a = 1. - smoothstep(.45, 1., l); o = vec4(c, a * vA); }`],
	halo: [`${V} in vec2 aQ; in vec4 aS; in vec3 aC; uniform float uRaioH; out vec2 vQ; out vec3 vC; void main(){ vec4 e = uMV * vec4(aS.xyz, 1.); vec4 d = uP * vec4(e.xy, e.z + 1.5, 1.); vQ = aQ * 2. - 1.; e.xy += vQ * uRaioH; gl_Position = uP * e; gl_Position.z = d.z / d.w * gl_Position.w; vC = aC * (1. + .05 * sin(uT * 6. + aS.x * 7.)); }`,
		`${F} in vec2 vQ; in vec3 vC; uniform float uAcesa; void main(){ float l = length(vQ); o = vec4(vC * (exp(-l * l * 5.) * .45 + exp(-l * l * 60.) * .6) * (1. - smoothstep(.75, 1., l)) * uAcesa, 1.); }`],
};

/** Programas criados na primeira vez que são usados: quem nunca vê neve não compila a neve. */
export function programas(gl) {
	const feitos = {};
	return new Proxy(feitos, { get(alvo, nome) {
		if (alvo[nome] || !FONTES[nome]) return alvo[nome];
		const p = gl.createProgram();
		for (const [t, s] of [[gl.VERTEX_SHADER, FONTES[nome][0]], [gl.FRAGMENT_SHADER, FONTES[nome][1]]]) {
			const o = gl.createShader(t);
			gl.shaderSource(o, s); gl.compileShader(o);
			if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(`${nome}: ${gl.getShaderInfoLog(o)}`);
			gl.attachShader(p, o);
		}
		gl.linkProgram(p);
		if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${nome}: ${gl.getProgramInfoLog(p)}`);
		const u = {}, loc = {}, a = {};
		for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i), k = n.name.replace('[0]', ''); u[k] = [gl.getUniformLocation(p, n.name), n.type]; loc[k] = u[k][0]; }
		for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); }
		// `program.attribute` e `program.uniform` no formato do client: o drawModelsDepth e o Balanco leem daqui
		p.attribute = a; p.uniform = loc;
		return (alvo[nome] = { p, u, a });
	} });
}
export function poe(gl, p, valores) {
	for (const k in valores) {
		const e = p.u[k];
		if (!e) continue;
		const [l, t] = e, v = valores[k];
		if (t === gl.FLOAT) { if (v.length) gl.uniform1fv(l, v); else gl.uniform1f(l, v); } else if (t === gl.INT || t === gl.SAMPLER_2D || t === gl.BOOL) gl.uniform1i(l, v);
		else if (t === gl.FLOAT_VEC2) gl.uniform2fv(l, v); else if (t === gl.FLOAT_VEC3) gl.uniform3fv(l, v); else if (t === gl.FLOAT_VEC4) gl.uniform4fv(l, v); else gl.uniformMatrix4fv(l, false, v);
	}
}
export const buf = (gl, d) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return b; };
export function attr(gl, p, b, lista, passo, div = 0) {
	gl.bindBuffer(gl.ARRAY_BUFFER, b);
	for (const [n, t, o] of lista) { const l = p.a[n]; if (l === undefined || l < 0) continue; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, t, gl.FLOAT, false, passo * 4, o * 4); gl.vertexAttribDivisor(l, div); }
}
export const solta = gl => { for (let i = 0; i < 8; i++) { gl.disableVertexAttribArray(i); gl.vertexAttribDivisor(i, 0); } };
export const liga = (gl, un, t) => { gl.activeTexture(gl.TEXTURE0 + un); gl.bindTexture(gl.TEXTURE_2D, t); };
/** Alvo fora da tela. Deixa o framebuffer da tela ligado: quem desenha nele durante o quadro chama ctx.restoreTarget(). */
export function alvo(gl, w, h, { fundo = false, suave = true } = {}) {
	const t = gl.createTexture(), f = gl.createFramebuffer();
	gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t);
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
	const q = suave ? gl.LINEAR : gl.NEAREST;
	for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, q], [gl.TEXTURE_MAG_FILTER, q], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
	gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
	let r = null;
	if (fundo) { r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r); gl.bindRenderbuffer(gl.RENDERBUFFER, null); }
	gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
	gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
	return { t, f, w, h, solta() { gl.deleteTexture(t); gl.deleteFramebuffer(f); if (r) gl.deleteRenderbuffer(r); } };
}
export { NL };
