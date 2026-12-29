/**
 * Renderer/Effects/DanoNumeros.js — números de dano que não cobrem o monstro (#1691). Página de teste: scripts/dano-harness.
 *
 * O Damage.js do client entrega cada número aqui (add) e só desenha ele mesmo no visual clássico. Aqui o número:
 *   - tem tamanho fixo na TELA (não cresce com o zoom) e nasce quase no tamanho final, sem o salto de 5x;
 *   - sobe em colunas ACIMA da cabeça do alvo: 3 colunas para os seus, 2 à direita para os do grupo;
 *   - nunca fica em cima de outro da mesma coluna: quem chega empurra os antigos para cima;
 *   - crítico só pela cor e por um "!", sem a explosão.
 * Quem bateu: `de(id)` no começo de cada pacote de golpe (Entity.js). Os números daquele pacote ficam juntos num lote até o próximo
 * quadro ou o próximo pacote; é aí que o golpe múltiplo vira "cada golpe" ou "só o total". O total corrente do client (COMBO) não é usado,
 * a não ser quando ele é o único número que o client manda (algumas skills de combo azul).
 * Dono de área e armadilha: `area(unidade, dono)`.
 *
 *   dano.cfg / usa(cfg)      a configuração (Esc → Números de dano: UI/Components/DanoWindow); guardada no localStorage, chave "Dano"
 *   Palco, glifo             as colunas de um alvo e o desenho de um texto; a janela usa os dois na amostra
 * Desempenho: a textura de cada texto é guardada e reaproveitada; no máximo MAX_FAIXA números por coluna.
 * Instalado por scripts/mochila/dano.py.
 */
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import DB from 'DB/DBManager.js';
import Sound from 'Audio/SoundManager.js';
import MapPreferences from 'Preferences/Map.js';
import Mouse from 'Controls/MouseEventHandler.js';
import WebGL from 'Utils/WebGL.js';
import SpriteRenderer from 'Renderer/SpriteRenderer.js';
import { mat4, vec4 } from 'Utils/gl-matrix.js';

/** Os padrões são os escolhidos pelo usuário na prévia (29/12/2026). */
export const PADRAO = {
	novo: true,          // false = o visual clássico do client
	tam: 70, opac: 40,   // %
	dur: 1100,           // ms na tela
	curto: true,         // 559K no lugar de 558.754
	juntar: false,       // soma golpes seguidos do mesmo personagem no mesmo alvo
	multi: 'cada',       // golpe múltiplo: 'cada' golpe ou só o 'total'
	grupo: 'discreto',   // dano dos outros personagens: 'discreto', 'igual' ou 'nao'
	gtam: 70, gopac: 60, // % do tamanho e da opacidade dos seus, no modo discreto
	cura: 'todas'        // 'todas', 'minhas' ou 'nao'
};
export const LIMITES = { tam: [40, 250], opac: [10, 100], dur: [500, 2500], gtam: [40, 100], gopac: [20, 100] };
const OPCOES = { multi: ['cada', 'total'], grupo: ['discreto', 'igual', 'nao'], cura: ['todas', 'minhas', 'nao'] };

// os mesmos bits do Damage.TYPE (importar o Damage.js aqui daria um ciclo)
const T = { HEAL: 1, MISS: 2, COMBO: 16, SP: 64, CRIT: 128, COMBO_B: 1024 };
const CORES = { dano: [255, 255, 255], crit: [250, 199, 117], recebido: [255, 112, 98], cura: [125, 255, 138], sp: [125, 184, 255], miss: [207, 214, 224] };
const BASE = 16;          // px da letra em 100%
const SOBE = 93;          // px que o número sobe na vida toda, em 100%
const JUNTA_MS = 280;
const MAX_FAIXA = 8;
const MEUS = [1, 0, 2], GRUPO = [3, 4]; // índices das colunas, na ordem de preferência
const FONTE = 'Verdana, Arial, sans-serif';

const lim = (v, [a, b]) => Math.min(b, Math.max(a, v));
/** Configuração sempre completa e dentro dos limites, venha de onde vier. */
export function limpa(v) {
	const c = { ...PADRAO };
	for (const k of Object.keys(PADRAO)) {
		const x = v?.[k];
		if (typeof PADRAO[k] === 'boolean' && typeof x === 'boolean') c[k] = x;
		else if (LIMITES[k] && Number.isFinite(x)) c[k] = lim(Math.round(x), LIMITES[k]);
		else if (OPCOES[k]?.includes(x)) c[k] = x;
	}
	return c;
}
const guardado = Preferences.get('Dano', { v: { ...PADRAO } }, 1.0);
export const dano = { cfg: limpa(guardado.v) };
export function usa(v) {
	dano.cfg = guardado.v = limpa(v);
	guardado.save?.();
}

/** 558754 -> "559K", 19589000 -> "19,6M"; sem encurtar, com ponto de milhar. */
export function texto(v, curto = dano.cfg.curto) {
	if (curto && v >= 1e4) {
		for (const [n, s] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) {
			// 999.600 arredondaria para "1000K": passa para a casa de cima
			if (v < n * 0.9995) continue;
			const x = v / n;
			return (s === 'K' || x >= 99.95 ? String(Math.round(x)) : x.toFixed(1).replace('.0', '').replace('.', ',')) + s;
		}
	}
	return String(v).replace(/\B(?=(\d{3})+$)/g, '.');
}

// ---------------------------------------------------------------- colunas de um alvo
export class Palco {
	constructor() {
		this.faixas = [[], [], [], [], []];
		this.alt = 0;
		this.antes = 0;
	}

	get vazio() {
		return this.faixas.every(f => !f.length);
	}

	/** n = { v, tipo, crit, meu, src, cor } */
	cai(n, agora) {
		const c = dano.cfg;
		if (!n.meu && c.grupo === 'nao') return;
		const onde = n.meu || c.grupo === 'igual' ? MEUS : GRUPO;
		if (c.juntar && n.tipo !== 'miss') {
			for (const i of onde) {
				const o = this.faixas[i].find(o => o.src === n.src && o.tipo === n.tipo && o.meu === n.meu && agora - o.t < JUNTA_MS);
				if (!o) continue;
				o.v += n.v;
				o.crit = o.crit || n.crit;
				return;
			}
		}
		// a coluna vazia ou a que tem mais folga embaixo
		let faixa = null, folga = -1;
		for (const i of onde) {
			const f = this.faixas[i], y = f.length ? f[0].y : Infinity;
			if (y > folga) {
				folga = y;
				faixa = f;
			}
		}
		faixa.unshift({ ...n, t: agora, y: 0 });
		if (faixa.length > MAX_FAIXA) faixa.pop();
	}

	/** Tira os vencidos, sobe os outros e chama fn(texto, cor, px, x, y, escala, opacidade): x e y em px a partir da cabeça, y para cima. */
	passo(agora, fn) {
		const c = dano.cfg, s = c.tam / 100, solto = c.grupo === 'discreto';
		const dt = lim(agora - (this.antes || agora), [0, 100]), sobe = SOBE * Math.max(1, s);
		this.antes = agora;
		const largura = px => px * 4.6;
		const pxMeu = Math.max(7, Math.round(BASE * s)), pxGrupo = Math.max(7, Math.round(BASE * s * c.gtam / 100));
		const x0 = largura(pxMeu) * 1.5 - largura(pxGrupo) * 0.5;
		for (let i = 0; i < 5; i++) {
			const f = this.faixas[i];
			while (f.length && agora - f[f.length - 1].t >= c.dur) f.pop();
			const x = i < 3 ? (i - 1) * largura(pxMeu) : x0 + (i - 2) * largura(pxGrupo);
			let piso = -Infinity;
			for (const n of f) {
				const idade = Math.max(0, agora - n.t) / c.dur, fraco = !n.meu && solto;
				const px = fraco ? pxGrupo : Math.round(pxMeu * (n.crit ? 1.15 : 1));
				const alvo = Math.max(sobe * idade, piso);
				// quem é empurrado sobe rápido, mas sem pular
				n.y = alvo - n.y > 0 ? n.y + (alvo - n.y) * Math.min(1, dt / 50) : alvo;
				piso = alvo + px * 1.15;
				const some = idade < 0.64 ? 1 : 1 - (idade - 0.64) / 0.36;
				const escala = 1 + 0.35 * Math.max(0, 1 - (agora - n.t) / 120);
				const txt = n.tipo === 'miss' ? 'Miss' : texto(Math.floor(n.v)) + (n.crit ? '!' : '');
				fn(txt, n.cor || CORES[n.crit && n.tipo === 'dano' ? 'crit' : n.tipo], px, x, n.y, escala, Math.max(0, c.opac / 100 * (fraco ? c.gopac / 100 : 1) * some));
			}
		}
	}
}

/** O texto em branco com contorno preto, no tamanho pedido (a cor entra multiplicando, e o contorno continua preto). */
export function glifo(txt, px) {
	const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'), borda = Math.max(2, px * 0.2), fonte = `bold ${px}px ${FONTE}`;
	ctx.font = fonte;
	canvas.width = Math.ceil(ctx.measureText(txt).width + borda * 2 + 2);
	canvas.height = Math.ceil(px * 1.1 + borda * 2 + 2);
	ctx.font = fonte;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.lineJoin = 'round';
	ctx.lineWidth = borda;
	ctx.strokeStyle = '#000';
	ctx.strokeText(txt, canvas.width / 2, canvas.height / 2);
	ctx.fillStyle = '#fff';
	ctx.fillText(txt, canvas.width / 2, canvas.height / 2);
	return canvas;
}

// ---------------------------------------------------------------- entrada: os golpes
const areas = new Map();     // unidade de skill no chão -> dono
const palcos = new Map();    // entidade -> Palco
let espera = [];             // números que ainda não chegaram na hora
let lote = null;

export function area(unidade, dono) {
	areas.delete(unidade);
	areas.set(unidade, dono);
	if (areas.size > 600) areas.delete(areas.keys().next().value);
}
/** Começo de um pacote de golpe: os próximos números são de `id` (personagem, monstro ou área de skill). */
export function de(id) {
	fecha();
	const src = areas.get(id) ?? id;
	lote = { src, meu: [Session.Entity?.GID, Session.homunId, Session.mercId].includes(src), golpes: [], totais: [] };
}

/** Recebe o que iria para o Damage.add. Devolve false no visual clássico (o client desenha). */
export function add(valor, entity, tick, arma, type, cor) {
	if (!dano.cfg.novo) return false;
	if (!(valor >= 0) || !entity) return true;
	const euAlvo = entity === Session.Entity, pc = entity.objecttype === entity.constructor.TYPE_PC;
	if (type & (T.HEAL | T.SP)) {
		// EF_*_NUMBER com cor própria: os azuis são SP, o resto é cura
		const azul = type & T.SP || (cor !== undefined && (cor & 0xff) > ((cor >>> 8) & 0xff));
		if (valor && (dano.cfg.cura === 'todas' || (dano.cfg.cura === 'minhas' && euAlvo))) {
			espera.push({ tick, entity, n: { v: valor, tipo: azul ? 'sp' : 'cura', crit: false, meu: euAlvo, src: 0 } });
		}
		return true;
	}
	if (!lote) lote = { src: 0, meu: true, golpes: [], totais: [] };
	const meu = lote.meu || euAlvo;
	if (Math.floor(valor) <= 0) {
		if (MapPreferences.miss) espera.push({ tick, entity, n: { v: 0, tipo: 'miss', crit: false, meu, src: lote.src } });
		return true;
	}
	const golpe = { tick, entity, arma, n: { v: valor, tipo: pc ? 'recebido' : 'dano', crit: !!(type & T.CRIT), meu, src: lote.src,
		cor: cor === undefined ? undefined : [(cor >>> 16) & 0xff, (cor >>> 8) & 0xff, cor & 0xff] } };
	(type & (T.COMBO | T.COMBO_B) ? lote.totais : lote.golpes).push(golpe);
	return true;
}
function fecha() {
	if (!lote) return;
	let { golpes, totais } = lote;
	lote = null;
	if (!golpes.length && totais.length) {
		// o client só manda o total corrente: cada golpe é a diferença
		let antes = 0;
		golpes = totais.map(g => {
			const v = g.n.v - antes;
			antes = g.n.v;
			return { ...g, n: { ...g.n, v: v > 0 ? v : g.n.v } };
		});
	}
	if (dano.cfg.multi === 'total' && golpes.length > 1) {
		const um = golpes[0];
		golpes = [{ ...um, n: { ...um.n, v: golpes.reduce((t, g) => t + g.n.v, 0), crit: golpes.some(g => g.n.crit) } }];
	}
	for (const g of golpes) espera.push(g);
}
/** O som do golpe sai junto com o número, como no client, mesmo com o número escondido. */
function som({ entity, arma }) {
	const s = entity.objecttype === entity.constructor.TYPE_PC ? DB.getJobHitSound(entity._job) : arma || arma === 0 ? DB.getWeaponHitSound(arma) : null;
	if (s) Sound.playPosition(s, entity.position);
}
export function free() {
	palcos.clear();
	areas.clear();
	espera = [];
	lote = null;
}

// ---------------------------------------------------------------- desenho no mapa
const VS = `#version 300 es
precision highp float;
in vec2 aPosition;
uniform vec4 uRect;
out vec2 vUv;
void main(void) {
	vUv = aPosition;
	gl_Position = vec4(uRect.xy + aPosition * uRect.zw, 0.0, 1.0);
}`;
const FS = `#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec4 uCor;
out vec4 fragColor;
void main(void) {
	fragColor = texture(uTex, vUv) * uCor;
}`;
const texturas = new Map();
const mvp = mat4.create(), ponto = vec4.create();
let prog = null, buffer = null, progGl = null;

function textura(gl, txt, px, agora) {
	const chave = px + '|' + txt;
	let t = texturas.get(chave);
	if (t) texturas.delete(chave);
	else {
		const canvas = glifo(txt, px);
		t = { tex: gl.createTexture(), w: canvas.width, h: canvas.height, uso: 0 };
		gl.bindTexture(gl.TEXTURE_2D, t.tex);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	}
	t.uso = agora;
	texturas.set(chave, t); // a mais usada por último
	return t;
}
function limpaTexturas(gl, agora) {
	for (const [chave, t] of texturas) {
		if (texturas.size <= 300 || agora - t.uso < 1000) break;
		gl.deleteTexture(t.tex);
		texturas.delete(chave);
	}
}

/** Quantos px a cabeça do alvo está acima do pé dele: a caixa do desenho na tela, sem tremer com a animação. */
function altura(p, entity, pe) {
	const r = entity.boundingRect, h = r && Number.isFinite(r.y1) && r.y1 < pe ? lim(pe - r.y1, [30, 420]) : 0;
	if (!p.alt) p.alt = h || 70;
	else if (h) p.alt += (h - p.alt) * (h > p.alt ? 0.2 : 0.02);
	return p.alt;
}

export function render(gl, modelView, projection, tick) {
	fecha();
	if (espera.length) {
		const falta = [];
		for (const g of espera) {
			if (g.tick > tick) {
				falta.push(g);
				continue;
			}
			if (tick - g.tick > 1000) continue; // a aba ficou parada: não despeja tudo de uma vez
			if (g.arma !== undefined || g.n.tipo === 'recebido') som(g);
			let p = palcos.get(g.entity);
			if (!p) palcos.set(g.entity, (p = new Palco()));
			p.cai(g.n, tick);
		}
		espera = falta;
	}
	if (!palcos.size) return;
	if (progGl !== gl) {
		prog = WebGL.createShaderProgram(gl, VS, FS);
		buffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
		texturas.clear();
		progGl = gl;
	}
	mat4.multiply(mvp, projection, modelView);
	// mesma correção de profundidade de agora: o runWithDepth não pode mexer no programa do sprite com o nosso ligado
	SpriteRenderer.runWithDepth(false, false, SpriteRenderer.disableDepthCorrection, () => desenha(gl, tick));
	limpaTexturas(gl, tick);
}
function desenha(gl, tick) {
	const W = Mouse.screen.width || innerWidth, H = Mouse.screen.height || innerHeight, k = devicePixelRatio || 1;
	gl.useProgram(prog);
	gl.activeTexture(gl.TEXTURE0);
	gl.uniform1i(prog.uniform.uTex, 0);
	gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
	gl.enableVertexAttribArray(prog.attribute.aPosition);
	gl.vertexAttribPointer(prog.attribute.aPosition, 2, gl.FLOAT, false, 0, 0);
	gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
	for (const [entity, p] of palcos) {
		if (p.vazio) {
			palcos.delete(entity);
			continue;
		}
		const pos = entity.position;
		vec4.set(ponto, pos[0] + 0.5, -pos[2], pos[1] + 0.5, 1); // como o Project do SpriteRenderer.vs
		vec4.transformMat4(ponto, ponto, mvp);
		const atras = ponto[3] <= 0.0001;
		const cx = (ponto[0] / ponto[3] * 0.5 + 0.5) * W, pe = (0.5 - ponto[1] / ponto[3] * 0.5) * H;
		// chefe alto com a cabeça fora da tela: os números descem até caber
		const base = atras ? 0 : Math.max(pe - altura(p, entity, pe) - 10, Math.min(pe, 120));
		p.passo(tick, (txt, cor, px, x, y, escala, a) => {
			if (atras || a <= 0) return;
			const t = textura(gl, txt, Math.max(1, Math.round(px * k)), tick), w = t.w / k * escala, h = t.h / k * escala;
			// no pixel inteiro, senão a letra pequena borra
			const l = Math.round((cx + x - w / 2) * k) / k, b = Math.round((base - y + h / 2) * k) / k;
			if (l > W || l + w < 0 || b < 0 || b - h > H) return;
			gl.bindTexture(gl.TEXTURE_2D, t.tex);
			// o canvas sobe com a primeira linha em v = 0: a altura do retângulo é para baixo
			gl.uniform4f(prog.uniform.uRect, l / W * 2 - 1, 1 - (b - h) / H * 2, w / W * 2, -h / H * 2);
			gl.uniform4f(prog.uniform.uCor, cor[0] / 255, cor[1] / 255, cor[2] / 255, a);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
		});
	}
	gl.disableVertexAttribArray(prog.attribute.aPosition);
}
/** Só leitura, para conferir pelo tools/jogo.mjs. */
globalThis.__danoDiag = () => ({ cfg: { ...dano.cfg }, alvos: palcos.size, numeros: [...palcos.values()].reduce((t, p) => t + p.faixas.reduce((s, f) => s + f.length, 0), 0), esperando: espera.length, texturas: texturas.size });
export default { add, de, area, free, render };
