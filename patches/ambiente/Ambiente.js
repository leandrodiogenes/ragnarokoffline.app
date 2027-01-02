/**
 * Renderer/Ambiente/Ambiente.js — grama, vento, chuva, neve, hora do dia e vida no mapa (épico 108, #1907 a #1912). Prévia aprovada e números:
 * ro-source/docs/ambiente/. Instalado por scripts/mochila/ambiente.py. Desenha pelos ganchos do client (Renderer/MapHooks.js); a tela de ajustes é o
 * AmbienteWindow.js.
 *
 *   Ambiente.O                  as opções (Preferences 'Ambiente'); mude com `Ambiente.muda({ ... })`
 *   Ambiente.perfil('equi')     max | equi | eco | longe | nada
 *   Ambiente.emprestado('nada') perfil de outro (a IA de itens, #1916) até `emprestado(null)`; a escolha do jogador não é mexida
 *   Ambiente.agora()            { clima, hora } deste momento, já resolvido o automático
 *   Ambiente.mede(ok)           quanto cada parte pesa neste mapa, em ms de placa
 *
 * Cada parte desligada não custa nada: sem grama não planta, sem chuva nem neve não há filme de molhado, sem poça não há espelho.
 * Uma falha no desenho desliga só o Ambiente (o MapHooks tira o gancho) e o jogo segue como era.
 */
import MapHooks from 'Renderer/MapHooks.js';
import Renderer from 'Renderer/Renderer.js';
import Camera from 'Renderer/Camera.js';
import EntityManager from 'Renderer/EntityManager.js';
import OccluderFade from 'Renderer/Map/OccluderFade.js';
import SpriteRenderer from 'Renderer/SpriteRenderer.js';
import Session from 'Engine/SessionStorage.js';
import Preferences from 'Core/Preferences.js';
import DB from 'DB/DBManager.js';
import Balanco from './Balanco.js';
import Grama from './Grama.js';
import Sons from './Sons.js';
import { Passos, Passaros } from './Passos.js';
import { programas, poe, buf, attr, solta, liga, alvo, NL } from './GL.js';

const PADRAO = { perfil: 'equi', qtd: 65, alt: 155, flor: 61, arv: true, abre: true, loot: true, pes: false, nuv: true, ref: true, vida: 100, lamp: true, som: 0, somP: 50,
	vento: 'calmo', dir: 20, clima: 'auto', inten: 100, luz: 'dia', hora: 21, ia: 'nada' };
const FREQ = { sol: 62, nublado: 16, chuva: 13, tempestade: 4, neblina: 5, neve: 50 };   // as barras de fábrica do clima automático
for (const [c, v] of Object.entries(FREQ)) PADRAO[`f_${c}`] = v;
const O = Preferences.get('Ambiente', { ...PADRAO }, 1.0);
for (const [k, v] of Object.entries(PADRAO)) if (O[k] === undefined) O[k] = v;
O.seu ??= null; O.seuAntes ??= null;   // o perfil Personalizado e o de antes dele
for (const k of ['somT', 'somR']) if (O[k] === undefined) O[k] = O.som;   // tempestade e trovões começam no volume que já era o da chuva
export const PERFIS = {
	max: { qtd: 100, alt: 155, flor: 61, arv: true, nuv: true, ref: true, vida: 100 }, equi: { qtd: 65, alt: 155, flor: 61, arv: true, nuv: true, ref: true, vida: 100 },
	eco: { qtd: 45, alt: 145, flor: 61, arv: true, nuv: false, ref: false, vida: 50 }, longe: { qtd: 25, alt: 120, flor: 40, arv: false, nuv: false, ref: false, vida: 0 },
};
const VENTO = { calmo: [30, 25], brisa: [70, 70], forte: [130, 100] };
// chuva, neve: o que cai; nub: céu fechado; nev: névoa; vento: soma à força
const CLIMA = { sol: {}, nublado: { nub: .6, vento: 8 }, chuva: { nub: .8, chuva: .6, nev: .1, vento: 20 }, tempestade: { nub: 1, chuva: 1.25, nev: .16, vento: 75, raio: 1 }, neve: { nub: .45, neve: 1, nev: .12, vento: 12 }, neblina: { nub: .5, nev: .6 } };
const HORAS = [[0, .27, .33, .55], [4.8, .29, .35, .57], [6.2, .95, .74, .66], [7.8, 1, .94, .86], [12, 1.03, 1.01, .98], [16, 1.03, .96, .86], [17.9, 1.06, .78, .58], [19.2, .5, .43, .58], [20.6, .27, .33, .55], [24, .27, .33, .55]];
const lim = (v, a, b) => Math.min(Math.max(v, a), b), misto = (a, b, t) => a + (b - a) * t, passo = (x, a, b) => lim((x - a) / (b - a), 0, 1);
const corDaHora = h => { let k = 0; while (HORAS[k + 1][0] < h) k++; const a = HORAS[k], b = HORAS[k + 1], t = (h - a[0]) / (b[0] - a[0]); return [1, 2, 3].map(j => misto(a[j], b[j], t)); };
const noite = h => 1 - passo(h, 5.2, 6.8) + passo(h, 17.6, 19.2);

// ---------------------------------------------------------------- lugar: ao ar livre ou não, e o clima automático
const CIDADES = /^(prontera|izlude|geffen|payon|pay_arche|morocc|alberta|aldebaran|al_de_gid|yuno|hugel|rachel|veins|einbroch|einbech|lighthalzen|comodo|umbala|louyang|amatsu|gonryun|ayothaya|xmas|moscovia|brasilis|dewata|malaya|mid_camp|mora|jawaii|arpg_hub|splendide|manuk|dicastes01|verus0\d|gl_gate|glast_01|cmd_fild|new_\d-\d|hw_town|ba_maison|rockrdg\d|lasagna|harboro\d)/;
/** As casas têm o começo do nome da cidade (payon_in01, yuno_lib): o nome e a tabela de lugares fechados do próprio client (indoorrswtable) as tiram. */
const FECHADO = /_in\d*(_|$)|_(dun\d*|lib|pre)(_|$)|campin|^new_\d-2/;
const arLivre = nome => (/_fild|fild\d/.test(nome) || CIDADES.test(nome)) && !FECHADO.test(nome) && DB.isIndoor(`${nome}.rsw`) !== true;
const gelado = nome => /^(xmas|xmas_fild|ice_|lutie)/.test(nome), quente = nome => /^(moc_|morocc|cmd_|ve_fild|veins|moc_fild)/.test(nome);
/**
 * Quanto cada clima aparece no automático: o jeito da região, vezes a barra do jogador (`f_*`, a partir de FREQ). Assim o deserto continua sem chuva e a
 * neve só cai onde é gelado. Tudo em zero: sol.
 */
const COMUM = [['sol', 62], ['nublado', 16], ['chuva', 13], ['tempestade', 4], ['neblina', 5]], FRIO = [['neve', 50], ['nublado', 25], ['sol', 25]], SECO = [['sol', 90], ['nublado', 10]];
function frequencias(nome) {
	const l = (gelado(nome) ? FRIO : quente(nome) ? SECO : COMUM).map(([c, p]) => [c, p * O[`f_${c}`] / FREQ[c]]), t = l.reduce((a, q) => a + q[1], 0);
	return t > 0 ? l.filter(q => q[1] > 0).map(([c, p]) => [c, p / t]) : [['sol', 1]];
}
/** O tempo muda a cada 12 minutos, por região (o começo do nome do mapa) e pelo relógio: todos os seus clients veem o mesmo, e voltar ao mapa não sorteia de novo. */
function automatico(nome, agora = Date.now()) {
	const r = nome.split(/_|\d/)[0], k = Math.floor(agora / 720000);
	let h = 2166136261 ^ k;
	for (const c of r) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
	h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
	const s = (h >>> 0) / 4294967296;
	const chances = frequencias(nome);
	let soma = 0;
	for (const [c, p] of chances) if (s < (soma += p)) return c;
	return chances.at(-1)[0];
}

// ---------------------------------------------------------------- estado
const C = { nub: 0, chuva: 0, neve: 0, nev: 0, vento: 0, raio: 0, molha: 0, chao: 0, clarao: 0 };
let gl = null, M = null, P = null, grama = null, QUAD = null, SORTE = null, PISA = null, REF = null, U = null, VP = null, ant = 0, fase = 0, tempo0 = 0, raioEm = 4, some = -1, topoEm = 0, emprestado = null, espera = null, raio = null;
/** Altura da grama agora: 1 normal, .16 deitada. Deita rápido quando alguém marca o chão (área de perigo, área de monstros) e só levanta 6 s depois da última. */
let rente = 1, marcaEm = -99;
const marcado = () => { for (const f of globalThis.__marcasNoChao || []) if (f()) return true; return false; };
const NS = 30000, rastro = [], passos = new Map();
const opcoes = () => { const p = emprestado || O.perfil; return p === 'nada' ? null : emprestado ? { ...O, ...PERFIS[p] } : O; };
let V = opcoes();
const climaAgora = () => (!M?.livre ? 'sol' : O.clima === 'auto' ? automatico(M.nome) : O.clima);
function horaAgora() {
	if (!M?.livre || O.luz === 'dia') return 12;
	if (O.luz === 'hora') return O.hora;
	const a = new Date(), h = a.getHours() + a.getMinutes() / 60;
	return O.luz === 'pc' ? h : (Date.now() / 120000) % 24;   // ciclo: um dia a cada 48 minutos
}

function mapaNovo(g, map) {
	if (gl !== g) { gl = g; P = programas(gl); grama = new Grama(gl); QUAD = buf(gl, new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1])); SORTE = buf(gl, Float32Array.from({ length: NS * 4 }, Math.random)); PISA = null; REF = null; }
	const w = map.width, h = map.height, v = new Float32Array(w * h * 48), H = map.cellHeights, A = map.cellAtlas, L = map.cellLight, linhas = new Uint32Array(h + 1);
	let n = 0, lo = Infinity, hi = -Infinity;
	// o quanto cada canto é reto (1 = plano), na média das células em volta: sem a média, a neve e a poça terminariam em triângulos
	const reto = new Float32Array((w + 1) * (h + 1)), quantos = new Uint8Array((w + 1) * (h + 1));
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const i = x + y * w, o = i * 4;
		if (map.cellTexture[i] < 0) continue;
		const a = (H[o + 1] + H[o + 3] - H[o] - H[o + 2]) / 4, b = (H[o + 2] + H[o + 3] - H[o] - H[o + 1]) / 4, r = 1 / Math.sqrt(1 + a * a + b * b);
		for (const c of [x + y * (w + 1), x + 1 + y * (w + 1), x + (y + 1) * (w + 1), x + 1 + (y + 1) * (w + 1)]) { reto[c] += r; quantos[c]++; }
	}
	for (let y = 0; y < h; y++) {
		linhas[y] = n;
		for (let x = 0; x < w; x++) {
			const i = x + y * w;
			if (map.cellTexture[i] < 0) continue;
			for (const k of [0, 1, 2, 2, 1, 3]) {
				const a = k & 1, b = k >> 1, o = n * 8, hh = H[i * 4 + k], c = x + a + (y + b) * (w + 1);
				v[o] = (x + a) * 2; v[o + 1] = hh; v[o + 2] = (y + b) * 2; v[o + 3] = A[i * 8 + k * 2]; v[o + 4] = A[i * 8 + k * 2 + 1]; v[o + 5] = L[i * 4 + a * 2]; v[o + 6] = L[i * 4 + 1 + b * 2]; v[o + 7] = reto[c] / quantos[c];
				lo = Math.min(lo, hh); hi = Math.max(hi, hh); n++;
			}
		}
	}
	linhas[h] = n;
	const alt = gl.createTexture();
	gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, alt);
	gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, H instanceof Float32Array ? H : Float32Array.from(H));
	for (const [k, t] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, t);
	gl.bindTexture(gl.TEXTURE_2D, null);
	const nome = String(map.name || '').toLowerCase().replace(/^\d{3}#/, '');
	const luzes = (map.lights || []).filter(l => l.world && l.radius > .5).map(l => ({ p: l.world, r: lim(l.radius * 1.2, 3, 12), c: l.rgb }));
	M = { map, nome, w, h, W: w * 2, H: h * 2, chao: buf(gl, v.subarray(0, n * 8)), n, linhas, alt, faixa: [lo - 45, hi + .5], cima: null, luzes, livre: arLivre(nome), visto: false };
	if (luzes.length) M.bLuz = buf(gl, new Float32Array(luzes.flatMap(l => [...l.p, l.r, ...l.c])));
	// entrou no mapa: o tempo já está como está, sem esperar a chuva molhar o chão
	const A0 = CLIMA[climaAgora()], f = O.inten / 100;
	for (const k of ['nub', 'chuva', 'neve', 'nev', 'vento', 'raio']) C[k] = (A0[k] || 0) * (k === 'nub' || k === 'raio' ? 1 : f);
	C.molha = C.chuva > 0 ? 1 : 0; C.chao = C.neve > 0 ? .85 : 0;
	topoEm = 0; some = -1; rastro.length = 0; passos.clear(); ant = 0;
	grama.entra(map); rente = 1; marcaEm = -99;   // a área marcada no mapa de antes não deita a grama deste
	if (PISA) limpaPisa();
}
function mapaSai() {
	espera = null;
	Sons.cala();   // sem mapa não há quadro para baixar o som: ele ficaria tocando na seleção de personagem
	if (!M) return;
	grama.sai();
	gl.deleteBuffer(M.chao); gl.deleteTexture(M.alt); M.cima?.solta(); if (M.bLuz) gl.deleteBuffer(M.bLuz);
	Balanco.ligado = false; Balanco.altura = null; Balanco.boneco = null;
	M = null; U = null;
}

// ---------------------------------------------------------------- tempo
function passa(dt) {
	const nome = climaAgora(), A = CLIMA[nome] || {}, k = 1 - Math.exp(-dt / 1.6), f = O.inten / 100;
	for (const n of ['nub', 'chuva', 'neve', 'nev', 'vento', 'raio']) { const v = (A[n] || 0) * (n === 'nub' || n === 'raio' ? 1 : f); C[n] += (v - C[n]) * k; if (Math.abs(C[n]) < .002) C[n] = 0; }
	C.molha = lim(C.molha + dt * (C.chuva > .05 ? .16 * C.chuva : -.03) + (C.chao > 0 && C.neve < .1 ? dt * .05 : 0), 0, 1);
	C.chao = lim(C.chao + dt * (C.neve > .1 ? .075 * C.neve : -.07 - .15 * C.chuva), 0, 1);
	if (C.neve > .3) C.molha = Math.max(0, C.molha - dt * .1);
	if (marcado()) marcaEm = tempo0;
	rente += ((tempo0 - marcaEm < 6 ? .16 : 1) - rente) * (1 - Math.exp(-dt * (tempo0 - marcaEm < 6 ? 9 : 1.5)));
	if (C.raio < .6) raioEm = Math.max(raioEm, 2.5);   // a tempestade chega antes do primeiro raio
	else if ((raioEm -= dt) < 0 && !Sons.abrindo()) { raioEm = Math.random() < .25 ? 3.5 + Math.random() * 2 : 6 + Math.random() * 10; raio = Sons.trovao(); }
	// o clarão pisca junto com cada golpe do trovão; o que cai longe é mais fraco
	const s = raio ? (performance.now() - raio.em) / 1000 : 0;
	C.clarao = raio ? Math.min((1 - .6 * raio.longe) * raio.golpes.reduce((a, [t, f]) => a + (s >= t ? .34 * f * Math.exp((t - s) * 8) : 0), 0), .42) : 0;
	if (raio && s > raio.golpes.at(-1)[0] + 1) raio = null;
	const [vf] = VENTO[O.vento] || VENTO.calmo;
	fase += dt * (5 + 5 * (vf + C.vento) / 100);
}

// ---------------------------------------------------------------- som (Sons.js). Não segue a música nem os efeitos do jogo: toca com eles desligados, e quem manda são as três barras da janela Ambiente. No Modo descanso, o "Clima" de lá.
function ouve() {
	const fundo = globalThis.__descansoClima ?? .5;
	Sons.ouve({ geral: V ? fundo : 0, chuva: C.chuva, raio: C.raio, O });
}

// ---------------------------------------------------------------- o quadro
const ve = (x, y, z, rx, ry) => { const q = VP, w = q[3] * x + q[7] * y + q[11] * z + q[15], pr = Camera.projection; return w > 1 && Math.abs(q[0] * x + q[4] * y + q[8] * z + q[12]) < w + rx * pr[0] && Math.abs(q[1] * x + q[5] * y + q[9] * z + q[13]) < w + ry * pr[5]; };
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
const eu = () => { const p = Session.Entity?.position; return p ? [p[0] + .5, -p[2], p[1] + .5] : [M.W / 2, 0, M.H / 2]; };
function uniformes(ctx, t) {
	const a = O.dir * Math.PI / 180, h = horaAgora(), esc = lim(noite(h), 0, 1), cor = corDaHora(h), sol = 1 - esc, pos = eu(), [vf, vr] = VENTO[O.vento] || VENTO.calmo, L = ctx.light, f = ctx.fog;
	const dia = cor.map((v, k) => v * misto(1, [.66, .71, .8][k] + .25 * Math.min(C.neve, 1), C.nub * (.45 + .55 * sol))).map((v, k) => Math.max(v, [.27, .33, .5][k])), lum = Math.max(...dia);
	const acesa = V.lamp ? lim(Math.max(esc, C.nub * C.chuva * .25), 0, 1) : 0, fundo = [.62, .72, .8].map((v, k) => misto(v, [.62, .66, .7][k], C.nub * .8) * misto(dia[k], lum, .2) + C.clarao * .3);
	const peso = Math.max(-(L?.direction?.[1] ?? -.7), 0), base = [0, 1, 2].map(k => lim(peso * (L?.diffuse?.[k] ?? 1) + (L?.ambient?.[k] ?? .3), 0, 1)), luz = new Float32Array(NL * 4), lc = new Float32Array(NL * 3);
	let n = 0;
	if (acesa > .02) for (const l of M.luzes.filter(q => ve(...q.p, q.r * 2, q.r * 2)).sort((p, q) => Math.hypot(p.p[0] - pos[0], p.p[2] - pos[2]) - Math.hypot(q.p[0] - pos[0], q.p[2] - pos[2])).slice(0, NL)) { luz.set([...l.p, l.r], n * 4); lc.set(l.c.map(v => v * acesa * 1.1), n * 3); n++; }
	// à noite, uma luz fraca acompanha quem joga, para o chão em volta continuar legível
	if (esc > .02 && M.livre && n < NL) { luz.set([pos[0], pos[1] - 1.6, pos[2], 9], n * 4); lc.set([1, .82, .58].map(v => v * esc * .5), n * 3); n++; }
	U = { uMV: ctx.modelView, uP: ctx.projection, uT: t, uTam: [M.W, M.H], uFaixa: M.faixa, uDir: [Math.cos(a), Math.sin(a)], uFase: fase, uFoco: pos, uLamp: luz, uLC: lc, uNL: n, uTopo: 3, uPisa: 4, uAltura: 5, uRefP: 7, uTex: 0, uLuz: 1,
		uForca: (vf + C.vento) / 100, uRaj: lim((vr + C.vento * .7) / 100, 0, 1), uMolha: C.molha, uPoca: 1, uNeve: C.chao, uChuva: Math.min(C.chuva, 1), uRaio: C.clarao, uNevoa: lim(C.nev, 0, 1.2), uNuv: V.nuv && M.livre ? (.3 + .14 * C.nub) * sol * (1 - 1.2 * Math.max(0, C.nub - .5)) : 0,
		uFundo: fundo, uDia: dia, uCorNev: [.8, .85, .9].map((v, k) => v * misto(dia[k], lum, .5)), uBase: base, uFog: [f.near, f.far, f.use && f.exist ? 1 : 0], uFogCor: Array.from(f.color || [0, 0, 0]), uAcesa: acesa, uRes: [Renderer.canvas.width, Renderer.canvas.height] };
	const claro = dia.every(v => v > .985);
	Balanco.boneco = claro ? null : dia.map(v => lim(v + C.clarao * .5, .5, 1.1));
	Object.assign(Balanco, { ligado: V.arv, dir: U.uDir, forca: U.uForca, raj: U.uRaj, fase, t, altura: M.alt, tam: U.uTam });
}
const luzJogo = () => {
	if (!V || !M || !U) return null;
	const d = U.uDia;
	return d.every(v => v > .985) ? null : { env: d.map(v => lim(v, 0, 1)) };
};
/** Tamanho do atlas do chão: a mesma conta do client (2 elevado a algo, 258 px por textura). */
const tamanho = () => { const n = M.map.textureNames.length, col = Math.round(Math.sqrt(n)), p2 = v => 2 ** Math.ceil(Math.log2(v)); return [p2(col * 258), p2(Math.ceil(Math.sqrt(n)) * 258)]; };
/** O mapa visto de cima: onde a gota para. Feito quando alguém precisa, e refeito uma vez, porque os modelos do mapa chegam depois do chão. */
function cima(ctx) {
	const agora = performance.now();
	if (M.cima && (!topoEm || agora < topoEm)) return;
	topoEm = M.cima ? 0 : agora + 3000;
	M.cima ||= alvo(gl, 2048, 2048, { fundo: true, suave: false });
	gl.bindFramebuffer(gl.FRAMEBUFFER, M.cima.f); gl.viewport(0, 0, 2048, 2048); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
	gl.clearColor(1, 1, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
	const p = P.topo;
	gl.useProgram(p.p); poe(gl, p, { uTam: [M.W, M.H], uFaixa: M.faixa, uTex: 0, uLiso: 1 });
	attr(gl, p, M.chao, [['aPosition', 3, 0]], 8); gl.drawArrays(gl.TRIANGLES, 0, M.n); solta(gl);
	poe(gl, p, { uLiso: 0 }); ctx.drawModelsDepth(p.p); solta(gl);
	gl.enable(gl.BLEND);
}
const limpaPisa = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, PISA.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null); };
/** Quem anda deixa marca na neve; ela some devagar. */
function pegadas(dt) {
	if (C.chao <= 0) return false;
	PISA ||= alvo(gl, 2048, 2048);
	if (some < 0) { limpaPisa(); some = 0; }
	some += dt;
	const l = [], meu = eu();
	EntityManager.forEach(e => {
		const K = e.constructor, pc = e.objecttype === K.TYPE_PC;
		if (!pc && e.objecttype !== K.TYPE_MOB || e.remove_tick) return;
		const x = e.position[0] + .5, z = e.position[1] + .5;
		if (Math.abs(x - meu[0]) > 45 || Math.abs(z - meu[2]) > 45) return;
		let o = passos.get(e);
		if (!o) { passos.set(e, { x, z, lado: 1 }); return; }
		const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz);
		if (d < (pc ? .62 : .95)) return;
		const a = Math.atan2(dz, dx);
		if (d < 3) { if (pc) { o.lado *= -1; l.push([x - Math.sin(a) * .17 * o.lado, z + Math.cos(a) * .17 * o.lado, .27, .16, a]); } else l.push([x, z, .42, .36, a]); }
		o.x = x; o.z = z;
	});
	if (passos.size > 300) passos.clear();
	const q = some > .5 ? 1 : 0;
	if (q) some = 0;
	if (!l.length && !q) return false;
	gl.bindFramebuffer(gl.FRAMEBUFFER, PISA.f); gl.viewport(0, 0, 2048, 2048); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
	const p = P.pisa;
	gl.useProgram(p.p); attr(gl, p, QUAD, [['aQ', 2, 0]], 2);
	if (q) { gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT); gl.blendFunc(gl.ONE, gl.ONE); poe(gl, p, { uOnde: [0, 0, 1, 1], uGiro: [1, 0], uCheio: 1 / 255 }); gl.drawArrays(gl.TRIANGLES, 0, 6); }
	gl.blendEquation(gl.MAX);
	for (const [x, z, a, b, g] of l) { poe(gl, p, { uOnde: [x / M.W * 2 - 1, z / M.H * 2 - 1, a / M.W * 2, b / M.H * 2], uGiro: [Math.cos(g), Math.sin(g)], uCheio: 0 }); gl.drawArrays(gl.TRIANGLES, 0, 6); }
	gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.DEPTH_TEST); solta(gl);
	return true;
}
/** Casas, árvores e quem está perto, de cabeça para baixo no plano do personagem: é o que as poças mostram. */
function espelho(ctx) {
	const w = Renderer.canvas.width / 3 | 0, h = Renderer.canvas.height / 3 | 0, y = eu()[1];
	if (!REF || REF.w !== w || REF.h !== h) { REF?.solta(); REF = alvo(gl, w, h, { fundo: true }); }
	const mv = mul(ctx.modelView, new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 2 * y, 0, 1]));
	gl.bindFramebuffer(gl.FRAMEBUFFER, REF.f); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
	gl.clearColor(...U.uFundo, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);   // a cor do céu: sem ela, o contorno de quem reflete ficaria preto
	const p = P.espelho;
	gl.useProgram(p.p); poe(gl, p, { ...U, uMV: mv }); liga(gl, 5, M.alt); gl.activeTexture(gl.TEXTURE0);
	Balanco.bind(gl, p.p.uniform); ctx.drawModelsDepth(p.p); Balanco.solta(); solta(gl);
	gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
	// Virar a tela nas duas matrizes deixa o pé no lugar e faz o boneco crescer para baixo. No alfa fica 1: "sempre vale".
	const vira = new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), mvF = mul(vira, mv), prF = mul(ctx.projection, vira), meu = eu();
	SpriteRenderer.bind3DContext(gl, mvF, prF, ctx.fog);
	let n = 0;
	EntityManager.forEach(e => {
		const K = e.constructor;
		if (n >= 30 || e.culled || ![K.TYPE_PC, K.TYPE_MOB, K.TYPE_NPC, K.TYPE_NPC_ABR].includes(e.objecttype) || Math.hypot(e.position[0] + .5 - meu[0], e.position[1] + .5 - meu[2]) > 16) return;
		n++;
		e.renderEntity?.(mvF, prF);
	});
	SpriteRenderer.unbind(gl);
	// quem brilha (Soul Link, visual com efeito) deixa a mistura somando luz, e o chão do client, que vem logo depois, sairia lavado
	gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
	gl.activeTexture(gl.TEXTURE0);
	U.uPlano = y; U.uTemRef = 1;
}
function texturas(tex) { liga(gl, 7, U.uTemRef ? REF.t : null); liga(gl, 5, M.alt); liga(gl, 4, PISA?.t || null); liga(gl, 3, M.cima?.t || null); liga(gl, 1, tex.lightmap); liga(gl, 0, tex.atlas); }
function largaTexturas() { for (const k of [7, 5, 4, 3, 2, 1, 0]) liga(gl, k, null); }
/** Molhado, poças, neve, sombra de nuvem, lampiões e bruma por cima do chão do client. */
function filme(tex) {
	if (!(C.molha > 0 || C.chao > 0 || U.uNuv > 0 || U.uNL || U.uNevoa > 0 || C.clarao > .01)) return;
	const p = P.filme, z = eu()[2] / 2, folga = Math.ceil(Camera.zoom * .35) + 24, de = M.linhas[lim(Math.floor(z - folga), 0, M.h)], ate = M.linhas[lim(Math.ceil(z + folga), 0, M.h)];
	gl.useProgram(p.p); poe(gl, p, U); texturas(tex);
	gl.blendFunc(gl.ONE, gl.SRC_ALPHA); gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2);
	attr(gl, p, M.chao, [['aPos', 3, 0], ['aUv', 2, 3], ['aLu', 2, 5], ['aReto', 1, 7]], 8); gl.drawArrays(gl.TRIANGLES, de, ate - de); solta(gl);
	gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
}
function telhado(ctx, tex) {
	if (!(C.chao > 0 || C.molha > .05)) return;
	const p = P.telhado;
	const m = U.uFoco, f = k => VP[k] * m[0] + VP[4 + k] * (m[1] - 1.2) + VP[8 + k] * m[2] + VP[12 + k], w = f(3);
	gl.useProgram(p.p); poe(gl, p, U); poe(gl, p, { uEu: [f(0) / w, f(1) / w, OccluderFade.isFading() ? OccluderFade.getStrength() : 0, 1 / (w - 1.2)] }); texturas(tex); gl.activeTexture(gl.TEXTURE0);
	gl.blendFunc(gl.ONE, gl.SRC_ALPHA); gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2);
	Balanco.bind(gl, p.p.uniform); gl.activeTexture(gl.TEXTURE0); ctx.drawModelsDepth(p.p); Balanco.solta(); solta(gl);
	gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
}
function relva(tex, t) {
	const vivos = [], loot = [], m = eu(), agora = performance.now();
	if (!rastro.length || agora - rastro[0][2] > 160) { rastro.unshift([m[0], m[2], agora]); rastro.length = Math.min(rastro.length, 5); }
	if (V.abre) { vivos.push([m[0], m[2], 1.55, 1]); rastro.slice(1, 4).forEach((r, k) => vivos.push([r[0], r[1], 1.2, .6 - k * .16])); }
	const perto = [];
	EntityManager.forEach(e => {
		const K = e.constructor, x = e.position[0] + .5, z = e.position[1] + .5, d = Math.hypot(x - m[0], z - m[2]);
		if (d > 34 || e === Session.Entity) return;
		if (V.abre && (e.objecttype === K.TYPE_MOB || e.objecttype === K.TYPE_PC) && !e.remove_tick) perto.push([x, z, 1.35, .8, d]);
		else if (V.loot && e.objecttype === K.TYPE_ITEM) loot.push([x, z, 1.9, d]);
	});
	perto.sort((a, b) => a[4] - b[4]).forEach(v => vivos.push(v.slice(0, 4)));
	loot.sort((a, b) => a[3] - b[3]);
	grama.pinta(P.grama, U, rente < .995 ? { ...V, alt: V.alt * rente } : V, { mv: U.uMV, ve, vivos, loot: loot.map(v => v.slice(0, 3)), t, tex });
}
function noAr() {
	const mv = U.uMV, n = Math.hypot(mv[0], mv[8]) || 1, a = Math.abs(mv[0]) / n, b = Math.abs(mv[8]) / n, vh = Camera.zoom * .1317, lx = vh * Renderer.canvas.width / Renderer.canvas.height * 1.25 + 8, lz = vh / .7 * 1.5 + 16, cx = [lx * a + lz * b, lx * b + lz * a];
	const area = cx[0] * cx[1], v = M.livre ? V.vida / 100 : 0, esc = lim(noite(horaAgora()), 0, 1), seco = 1 - lim(C.chuva * 3, 0, 1), frio = 1 - lim(C.neve * 3 + C.chao * 2, 0, 1), verde = grama.temAlguma() ? 1 : .25;
	const lista = [];
	if (C.chuva > 0) lista.push(['respingo', area * 2.6 * C.chuva], ['gota', area * 5 * C.chuva]);
	if (C.neve > 0) lista.push(['vida', area * 2.8 * C.neve, 0]);
	if (v) lista.push(['vida', area * .035 * v * verde * (.5 + U.uForca) * frio, 1], ['vida', area * .009 * v * verde * seco * frio * (1 - esc) * (1 - C.nub * .8), 3], ['vida', area * .06 * v * verde * esc * seco * frio, 2, 1], ['vida', area * .1 * v * verde * seco * frio * (1 - esc) * (1 - C.nub), 4, 1]);
	const luzes = U.uAcesa > .02 && M.bLuz;
	if (!lista.some(l => l[1] >= 1) && !luzes) return;
	gl.depthMask(false); liga(gl, 5, M.alt); liga(gl, 3, M.cima?.t || null); gl.activeTexture(gl.TEXTURE0);
	for (const [nome, q, tipo, soma] of lista) {
		const k = Math.min(NS, q | 0);
		if (k < 1) continue;
		gl.blendFunc(gl.SRC_ALPHA, soma ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
		const p = P[nome];
		gl.useProgram(p.p); poe(gl, p, U); poe(gl, p, { uCaixa: cx, uTipo: tipo || 0 });
		attr(gl, p, QUAD, [['aQ', 2, 0]], 2); attr(gl, p, SORTE, [['aS', 4, 0]], 4, 1); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, k); solta(gl);
	}
	if (luzes) {
		const p = P.halo;
		gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(p.p); poe(gl, p, U); poe(gl, p, { uRaioH: 1.9 + U.uNevoa * 2.4 });
		attr(gl, p, QUAD, [['aQ', 2, 0]], 2); attr(gl, p, M.bLuz, [['aS', 4, 0], ['aC', 3, 4]], 7, 1); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, M.luzes.length); solta(gl);
	}
	liga(gl, 5, null); liga(gl, 3, null); gl.activeTexture(gl.TEXTURE0);
	gl.depthMask(true); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
}

// ---------------------------------------------------------------- medição
let med = null, mudo = null, EXT = null;
const PARTES = [['grama', 'Grama e vento'], ['filme', 'Chuva, neve e sombras no chão'], ['espelho', 'Reflexo das poças'], ['telhado', 'Casas e árvores molhadas'], ['noAr', 'O que cai e voa']];
function parte(nome, fn) {
	if (mudo === nome) return;
	if (!med || med.nome !== nome || med.q) { fn(); return; }
	const q = gl.createQuery();
	gl.beginQuery(EXT.TIME_ELAPSED_EXT, q); fn(); gl.endQuery(EXT.TIME_ELAPSED_EXT);
	med.q = q;
}
/** Mede cada parte em 16 quadros e fica com o menor valor: o jogo usa a placa ao mesmo tempo, e só o menor é dela. ok([[nome, ms], ...]) */
function mede(ok) {
	EXT ||= gl?.getExtension('EXT_disjoint_timer_query_webgl2');
	if (!EXT || !M || med) { ok(null); return; }
	const r = PARTES.map(([, n]) => [n, Infinity]);
	let k = 0, vez = 0, quadros = 0;
	med = { nome: PARTES[0][0], q: null, espera: 0 };
	const passo1 = () => {
		if (++quadros > 1500 || !M) { med = null; ok(r.map(([n, v]) => [n, Number.isFinite(v) ? v : 0])); return; }
		if (med.q && gl.getQueryParameter(med.q, gl.QUERY_RESULT_AVAILABLE)) {
			if (!gl.getParameter(EXT.GPU_DISJOINT_EXT)) r[k][1] = Math.min(r[k][1], gl.getQueryParameter(med.q, gl.QUERY_RESULT) / 1e6);
			gl.deleteQuery(med.q); med.q = null;
			if (++vez >= 16) { vez = 0; k++; }
		} else if (!med.q && ++med.espera > 12) { med.espera = 0; r[k][1] = Math.min(r[k][1], 0); vez = 0; k++; }   // esta parte não está desenhando nada agora
		if (k >= PARTES.length) { med = null; ok(r.map(([n, v]) => [n, Number.isFinite(v) ? v : 0])); return; }
		med.nome = PARTES[k][0];
		requestAnimationFrame(passo1);
	};
	requestAnimationFrame(passo1);
}

// ---------------------------------------------------------------- gancho
const gancho = {
	name: 'Ambiente',
	init(g, map) { Passaros.entra(String(map.name || '').toLowerCase().replace(/^\d{3}#/, ''), map); if (opcoes()) mapaNovo(g, map); else espera = [g, map]; },   // desligado, a entrada no mapa não paga nada; ligar depois monta na hora
	free() { Passaros.sai(); mapaSai(); },
	light: luzJogo,
	render(estagio, ctx) {
		// desligado, vale sempre: sem o nosso clima é sempre dia de sol
		if (estagio === 'begin') Passaros.canta(!V || !M || (C.chuva < .05 && C.neve < .1 && C.raio < .05 && noite(horaAgora()) < .4));
		try { quadro(estagio, ctx); } catch (erro) { arruma(estagio === 'begin' && ctx); throw erro; }   // o MapHooks tira o gancho; a placa volta ao estado que o client espera
	},
};
/** Uma falha no meio de um desenho deixaria a placa com a mistura, a profundidade ou o alvo trocados, e estragaria o resto da tela. */
function arruma(ctx) {
	if (!gl) return;
	gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
	gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null); solta(gl); largaTexturas(); gl.activeTexture(gl.TEXTURE0);
	if (ctx) ctx.restoreTarget();   // só o começo do quadro desenha fora da tela
}
function quadro(estagio, ctx) {
	if (espera && estagio === 'begin' && opcoes()) { const [g, map] = espera; espera = null; mapaNovo(g, map); ctx.restoreTarget(); }
	if (!M) return;
	V = opcoes();
	if (!V) { Balanco.ligado = false; Balanco.boneco = null; U = null; if (estagio === 'begin') ouve(); return; }
	if (estagio === 'begin') {
		const agora = performance.now() / 1000, dt = ant ? lim(agora - ant, 0, 3) : 0;
		ant = agora; tempo0 += Math.min(dt, .1);
		VP = mul(ctx.projection, ctx.modelView);
		passa(dt);
		uniformes(ctx, tempo0 % 3600);
		Passos.anda({ mapa: M.map, grama, neve: C.chao, volume: O.somP / 100 });
		const m = U.uFoco;
		let mexeu = false;
		if (V.qtd && !grama.verde && grama.alguma) { const atlas = M.map.groundTextures().atlas, t = atlas && tamanho(atlas); if (t) mexeu = grama.le(P.copia, QUAD, atlas, t[0] >> 2, t[1] >> 2); }
		if (V.qtd) grama.planta(m[0], m[2], tempo0, V, M.visto ? 2.5 : 25);
		M.visto ||= grama.temAlguma();
		const usa = C.chuva > 0 || C.chao > 0 || C.neve > 0 || C.molha > 0 || V.vida > 0;
		if (usa && (!M.cima || topoEm && performance.now() > topoEm)) { cima(ctx); mexeu = true; }
		if (pegadas(dt)) mexeu = true;
		U.uTemRef = 0;
		if (V.ref && C.molha > .05 && C.chao < .9) parte('espelho', () => { espelho(ctx); mexeu = true; });
		if (mexeu) { liga(gl, 5, null); gl.activeTexture(gl.TEXTURE0); ctx.restoreTarget(); }
		ouve();
		return;
	}
	if (!U) return;
	const tex = M.map.groundTextures();
	if (!tex.atlas || !tex.lightmap) return;
	if (estagio === 'ground') { parte('filme', () => filme(tex)); largaTexturas(); } else if (estagio === 'models') {
		parte('telhado', () => telhado(ctx, tex));
		if (V.qtd && V.alt) { liga(gl, 5, M.alt); liga(gl, 3, M.cima?.t || null); parte('grama', () => relva(tex, tempo0)); }
		largaTexturas();
	} else if (estagio === 'end') parte('noAr', noAr);
}
const tira = MapHooks.register(gancho);

const ouvintes = new Set();
let iaPrazo = 0, iaLigada = false, iaNao = false;   // iaNao: o jogador trocou de perfil com ela desenhando; vale o dele até ela parar
const Ambiente = {
	O, PERFIS, FREQ, frequencias, automatico, C, Sons, Passaros, chao: () => M && Passos.aqui(M.map, grama, C.chao, Session.Entity.position), chaos: () => M && Passos.texturas(M.map), mede, tira, ouve,
	/**
	 * Muda opções e guarda. Mexer num detalhe que o perfil controla vira o Personalizado ('seu'), que fica em O.seu: dá para testar outro perfil e voltar.
	 * Se ele nasceu de um ajuste feito em cima de outro perfil, o Personalizado de antes fica em O.seuAntes, e `voltaSeu` o devolve.
	 */
	muda(novo) {
		const det = Object.keys(novo).some(k => k in PERFIS.max) && !novo.perfil;
		Object.assign(O, novo);
		if (det) {
			if (O.perfil !== 'seu' && O.seu) O.seuAntes = O.seu;
			O.perfil = 'seu';
		}
		if (O.perfil === 'seu') O.seu = Object.fromEntries(Object.keys(PERFIS.max).map(k => [k, O[k]]));
		O.save?.();
		if (novo.perfil && iaLigada) { iaNao = true; emprestado = null; } else if ('ia' in novo && iaLigada) { iaNao = false; this.ia(true); }
		for (const fn of ouvintes) fn();
	},
	perfil(nome) { this.muda({ ...(PERFIS[nome] || (nome === 'seu' && O.seu) || {}), perfil: nome }); },
	/** Troca o Personalizado pelo de antes; de novo, desfaz a troca. */
	voltaSeu() { const a = O.seuAntes; if (!a) return; O.seuAntes = O.seu; O.seu = a; this.perfil('seu'); },
	emprestado(nome) { emprestado = nome && nome !== 'igual' && (PERFIS[nome] || nome === 'nada') ? nome : null; for (const fn of ouvintes) fn(); },
	/** A IA de itens começou (true) ou parou (false) de desenhar: o launcher avisa e repete a cada 20 s. Sem aviso por 90 s, volta sozinho (#1916). */
	ia(ligada) {
		clearTimeout(iaPrazo);
		iaLigada = Boolean(ligada);
		if (iaLigada) iaPrazo = setTimeout(() => this.ia(false), 90000);
		if (!iaLigada) iaNao = false;
		this.emprestado(iaLigada && !iaNao && O.perfil !== 'nada' ? O.ia : null);
	},
	emUso: () => emprestado || O.perfil,
	onMuda(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); },
	agora: () => ({ clima: climaAgora(), hora: horaAgora(), livre: !!M?.livre, mapa: M?.nome, grama: grama?.temAlguma() || false, tufos: grama?.tufos || 0, luzes: M?.luzes.length || 0 }),
	mudo(nome) { mudo = nome; },
	texturas: () => grama?.mapa ? grama.texturas() : [],
};
globalThis.__ambiente = Ambiente;
export default Ambiente;
