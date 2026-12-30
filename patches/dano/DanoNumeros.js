/**
 * Renderer/Effects/DanoNumeros.js — números de dano que não cobrem o monstro (#1691). Página de teste: scripts/dano-harness.
 *
 * O Damage.js do client entrega cada número aqui (add) e só desenha ele mesmo no visual clássico. Todos têm tamanho fixo na TELA (não
 * crescem com o zoom), ficam acima da cabeça do alvo e mostram o crítico pela cor e por um "!". Visuais (cfg.visual):
 *   - colunas  3 colunas para os seus golpes, 2 à direita para os do grupo; quem chega empurra os antigos para cima;
 *   - placar   um contador por alvo (total, golpes, maior golpe, grupo e o DPS do widget) que apaga e zera quando você para de bater. SEM barra nenhuma:
 *              o usuário confundiu com a vida do monstro (#1692);
 *   - leque    os números saltam em arcos para os dois lados, em trilhos; golpe forte sai maior e o crítico sobe reto pelo meio;
 *   - classico o do client.
 * Adaptar para área (cfg.area; placar e leque): com 3 ou mais alvos seus ao mesmo tempo, o placar vira um só para a área toda, com um
 * total pequeno em cada monstro (cfg.pequeno), e o leque encurta os arcos, soma os golpes seguidos e esconde o grupo discreto.
 * Cura, SP, Miss e dano em personagem saem sempre em colunas.
 * Quem bateu: `de(id)` no começo de cada pacote de golpe (Entity.js). Os números daquele pacote ficam juntos num lote até o próximo
 * quadro ou o próximo pacote; é aí que o golpe múltiplo vira "cada golpe" ou "só o total". O total corrente do client (COMBO) não é usado,
 * a não ser quando ele é o único número que o client manda (algumas skills de combo azul).
 * Dono de área e armadilha: `area(unidade, dono)`.
 *
 *   dano.cfg / usa(cfg)      a configuração (Esc → Números de dano: UI/Components/DanoWindow); guardada no localStorage, chave "Dano"
 *   Cena, glifo              os números de todos os alvos e o desenho de um texto; a janela usa os dois na amostra
 * Desempenho: a textura de cada texto é guardada e reaproveitada; no máximo MAX_FAIXA números por coluna. O total pequeno do placar troca
 * de texto no máximo 10 vezes por segundo.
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
	visual: 'colunas',   // 'colunas', 'placar', 'leque' ou 'classico' (o do client)
	area: true,          // placar e leque se adaptam com 3 ou mais alvos
	pequeno: true,       // placar em área: o total pequeno em cada monstro
	dps: true,           // placar: o DPS do widget do Medidor de DPS (some com o medidor desligado)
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
const OPCOES = { visual: ['colunas', 'placar', 'leque', 'classico'], multi: ['cada', 'total'], grupo: ['discreto', 'igual', 'nao'], cura: ['todas', 'minhas', 'nao'] };

// os mesmos bits do Damage.TYPE (importar o Damage.js aqui daria um ciclo)
const T = { HEAL: 1, MISS: 2, COMBO: 16, SP: 64, CRIT: 128, COMBO_B: 1024 };
const CORES = { dano: [255, 255, 255], crit: [250, 199, 117], recebido: [255, 112, 98], cura: [125, 255, 138], sp: [125, 184, 255], grupo: [181, 212, 244], dps: [159, 225, 203], miss: [207, 214, 224] };
const BASE = 16;          // px da letra em 100%
const SOBE = 93;          // px que o número sobe na vida toda, em 100%
const JUNTA_MS = 280;
const FIRME_MS = 800, ZERA_MS = 900; // placar: quando começa a apagar e, somado à duração, quando zera
const ALVO_MS = 1500;                // por quanto tempo um alvo conta como "da área" depois do último golpe seu
export const BRILHO = '\u0001';      // o "texto" do brilho do crítico no leque
const MAX_FAIXA = 8;
const MEUS = [1, 0, 2], GRUPO = [3, 4]; // índices das colunas, na ordem de preferência
const FONTE = 'Verdana, Arial, sans-serif';

const lim = (v, [a, b]) => Math.min(b, Math.max(a, v));
/** Configuração sempre completa e dentro dos limites, venha de onde vier. */
export function limpa(v) {
	const c = { ...PADRAO };
	if (v?.novo === false) c.visual = 'classico'; // configuração da #1691, antes de haver mais de um visual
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
		this.arcos = [[], [], [], [], [], [], [], []]; // leque: 0-5 os lados (par = esquerda), 6 crítico, 7 grupo
		this.vez = 0;
		this.antes = 0;
	}

	get vazio() {
		return this.faixas.every(f => !f.length) && this.arcos.every(f => !f.length);
	}

	/** Leque: n.forca (0 a 1) é o tamanho do golpe perto da média dos seus. */
	salta(n, agora, area) {
		const c = dano.cfg, meu = n.meu || c.grupo === 'igual';
		if (!meu && area) return;
		const a = this.arcos;
		if (c.juntar) {
			const o = a.map(f => f[0]).find(o => o && o.src === n.src && o.crit === n.crit && agora - o.t < JUNTA_MS);
			if (o) {
				o.v += n.v;
				return;
			}
		}
		const onde = !meu ? [7] : n.crit ? [6] : area ? [0, 1] : [0, 1, 2, 3, 4, 5];
		// o trilho parado há mais tempo, alternando os lados no empate
		let i = onde[0], antiga = Infinity;
		for (let k = 0; k < onde.length; k++) {
			const x = onde[(k + this.vez) % onde.length], t = a[x].length ? a[x][0].t : -Infinity;
			if (t < antiga) {
				antiga = t;
				i = x;
			}
		}
		this.vez++;
		// trilho ainda ocupado na saída: soma, em vez de sair um número em cima do outro
		const o = a[i][0];
		if (o && agora - o.t < (area ? 380 : i === 6 ? 330 : 260)) {
			o.v += n.v;
			o.forca = Math.max(o.forca, n.forca);
			return;
		}
		a[i].unshift({ ...n, t: agora, lado: i === 7 ? (this.vez % 2 ? 1 : -1) : i % 2 ? 1 : -1, trilho: 1 + (i >> 1), curto: area });
	}

	voa(agora, fn) {
		const c = dano.cfg, s = c.tam / 100, m = Math.max(0.8, s), solto = c.grupo === 'discreto';
		for (let i = 0; i < 8; i++) {
			const f = this.arcos[i];
			while (f.length && agora - f[f.length - 1].t >= c.dur) f.pop();
			for (const n of f) {
				const e = Math.max(0, agora - n.t) / c.dur, fraco = !n.meu && solto, a = c.opac / 100 * (fraco ? c.gopac / 100 : 1) * (e < 0.62 ? 1 : 1 - (e - 0.62) / 0.38);
				const escala = 1 + 0.35 * Math.max(0, 1 - (agora - n.t) / 120), txt = texto(Math.floor(n.v)) + (n.crit ? '!' : '');
				if (i === 6) {
					const y = (n.curto ? 60 : 90) * (1 - Math.pow(1 - e, 1.5)) * Math.max(1, s * 0.9);
					if (e < 0.28) fn(BRILHO, CORES.crit, 48, 0, y, 0.5 + e * 3, a * (1 - e / 0.28));
					fn(txt, n.cor || CORES.crit, Math.max(7, Math.round((n.curto ? 14 : 18) * s)), 0, y, escala, a);
					continue;
				}
				const longe = i === 7 ? 96 : n.curto ? 26 : 44 + n.trilho * 24, alto = i === 7 ? 44 : n.curto ? 58 : 80 + n.trilho * 52;
				const px = Math.max(7, Math.round((fraco ? BASE * c.gtam / 100 : n.curto ? 11 : 11 + 5 * n.forca) * s));
				// sobe até o fim (um arco que desce passa por cima do próximo) e cada trilho sai de uma altura
				const sai = i === 7 || n.curto ? 0 : (n.trilho - 1) * BASE * 1.3 * m;
				fn(txt, n.cor || CORES[fraco ? 'grupo' : 'dano'], px, n.lado * (38 + longe * e) * m, sai + alto * e * (1 - e * 0.4) * m, escala, a);
			}
		}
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
		this.voa(agora, fn);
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

// ---------------------------------------------------------------- todos os alvos
const conta = () => ({ v: 0, g: 0, n: 0, max: 0, t: 0, meu: -1e9, crit: false, conta: 0, txt: '', troca: -1e9, dy: 0 });
const some = (d, dur) => {
	const firme = Math.min(FIRME_MS, dur), fim = dur + ZERA_MS;
	return d <= firme ? 1 : Math.max(0, 1 - (d - firme) / (fim - firme));
};
export class Cena {
	constructor() {
		this.dps = null;          // () -> o DPS para o placar, ou null
		this.limpa();
	}

	limpa() {
		this.palcos = new Map();  // alvo -> Palco
		this.contas = new Map();  // alvo -> conta do placar
		this.geral = conta();     // o placar da área
		this.alvos = new Map();   // alvo -> último golpe seu
		this.area = false;
		this.sozinho = 0;
		this.ultimo = -1e9;
		this.media = 0;           // tamanho médio dos seus golpes
		this.lugar = null;        // onde está o placar da área
		this.antes = 0;
		this.foco = null;         // o placar que leva o DPS, que é um só para a luta toda
		this.dpsTxt = '';
		this.dpsHora = -1e9;
	}

	get vazia() {
		return !this.palcos.size && !this.contas.size && !this.geral.t;
	}

	cai(alvo, n, agora) {
		const c = dano.cfg, solta = n.tipo === 'dano' ? c.visual : 'colunas';
		if (!n.meu && c.grupo === 'nao') return;
		if (n.tipo === 'dano' && n.meu) {
			this.alvos.set(alvo, agora);
			this.ultimo = agora;
			this.media = this.media ? this.media * 0.95 + n.v * 0.05 : n.v;
			this.confere(agora);
		}
		if (solta === 'placar') {
			let k = this.contas.get(alvo);
			if (!k) this.contas.set(alvo, (k = conta()));
			for (const o of [k, this.geral]) {
				o.t = agora;
				if (!n.meu) {
					o.g += n.v;
					continue;
				}
				o.v += n.v;
				o.n++;
				o.max = Math.max(o.max, n.v);
				o.crit = n.crit;
				o.meu = agora;
			}
			if (n.meu && (!this.foco || agora - this.foco.meu > FIRME_MS)) this.foco = k;
			return;
		}
		let p = this.palcos.get(alvo);
		if (!p) this.palcos.set(alvo, (p = new Palco()));
		if (solta === 'leque') p.salta({ ...n, forca: this.media ? lim(n.v / (this.media * 2), [0, 1]) : 0.5 }, agora, this.area);
		else p.cai(n, agora);
	}

	/** Está batendo em vários? Entra com 3 alvos; sai só depois de um tempo batendo num só, ou quando a luta acaba. */
	confere(agora) {
		const c = dano.cfg;
		for (const [alvo, t] of this.alvos) if (agora - t > ALVO_MS) this.alvos.delete(alvo);
		if (!c.area || agora - this.ultimo > c.dur + ZERA_MS) {
			this.area = false;
			return;
		}
		if (this.alvos.size >= 3) this.area = true;
		if (this.alvos.size !== 1 || agora - this.ultimo > 500) this.sozinho = 0;
		else if (!this.sozinho) this.sozinho = agora;
		else if (agora - this.sozinho > ALVO_MS) this.area = false;
	}

	/**
	 * onde(alvo) -> { x, y } da cabeça na tela, ou null (atrás da câmera).
	 * fn(texto, cor, px, x, y, escala, opacidade, lado): x e y na tela; lado -1 = o texto termina em x, 1 = começa em x, 0 = no meio.
	 */
	passo(agora, onde, largura, fn) {
		const dt = lim(agora - (this.antes || agora), [0, 100]);
		this.antes = agora;
		this.confere(agora);
		for (const [alvo, p] of this.palcos) {
			if (p.vazio) {
				this.palcos.delete(alvo);
				continue;
			}
			const em = onde(alvo);
			p.passo(agora, (txt, cor, px, x, y, escala, a) => em && fn(txt, cor, px, em.x + x, em.y - y, escala, a, 0));
		}
		if (dano.cfg.visual !== 'placar') {
			this.contas.clear();
			this.geral = conta();
		} else this.placares(agora, dt, onde, largura, fn);
	}

	placares(agora, dt, onde, largura, fn) {
		const c = dano.cfg, s = c.tam / 100, fim = c.dur + ZERA_MS, postos = [];
		if (!c.dps || !this.dps) this.dpsTxt = '';
		else if (agora - this.dpsHora >= 500) {
			// no mesmo passo do widget
			this.dpsHora = agora;
			const v = this.dps();
			this.dpsTxt = v > 0 ? `${texto(Math.round(v))} DPS` : '';
		}
		const doGrupo = c.opac / 100 * (c.grupo === 'discreto' ? c.gopac / 100 : 1);
		for (const [alvo, k] of this.contas) {
			if (agora - k.t >= fim) {
				this.contas.delete(alvo);
				continue;
			}
			const em = onde(alvo);
			if (!em) continue;
			if (!this.area && k.n) {
				this.quadro(k, em.x, em.y - 30 * s, s, agora, dt, '', fn);
				continue;
			}
			if (this.area && !c.pequeno) continue;
			// o total pequeno: um só por monstro, sem ficar em cima do total do vizinho
			if (agora - k.troca > 100) {
				k.troca = agora;
				k.txt = texto(Math.floor(k.n ? k.v : k.g));
			}
			const px = Math.max(7, Math.round(BASE * 0.7 * s * (k.n || c.grupo !== 'discreto' ? 1 : c.gtam / 100))), alto = px * 1.2, meia = px * 2;
			let y = em.y - 4 * s;
			for (let volta = 0; volta < 12; volta++) {
				const b = postos.find(b => Math.abs(b.x - em.x) < b.meia + meia && Math.abs(b.y - y) < (b.alto + alto) / 2);
				if (!b) break;
				y = b.y - (b.alto + alto) / 2 - 0.5;
			}
			postos.push({ x: em.x, y, meia, alto });
			const dy = y - em.y;
			k.dy = k.dy ? k.dy + (dy - k.dy) * Math.min(1, dt / 90) : dy;
			const novo = k.crit && agora - k.meu < 140;
			fn(k.txt, k.n ? CORES[novo ? 'crit' : 'dano'] : CORES.grupo, px, em.x, em.y + k.dy, 1, (k.n ? c.opac / 100 : doGrupo) * some(agora - k.t, c.dur), 0);
		}
		const g = this.geral;
		if (!g.t) return;
		if (agora - g.t >= fim) {
			this.geral = conta();
			this.lugar = null;
			return;
		}
		if (!this.area || !g.n) {
			this.lugar = null;
			return;
		}
		// acima do monstro mais alto da área, andando devagar para não pular quando um morre
		const s2 = s * 1.15, em = [...this.alvos.keys()].map(onde).filter(Boolean);
		if (em.length) {
			const alvo = { x: em.reduce((t, p) => t + p.x, 0) / em.length, y: Math.min(...em.map(p => p.y), ...postos.map(p => p.y - p.alto / 2)) - 32 * s2 };
			alvo.x = lim(alvo.x, [100 * s2, Math.max(100 * s2, largura - 100 * s2)]);
			alvo.y = Math.max(alvo.y, 45 * s2);
			const k = 1 - Math.exp(-dt / 260);
			this.lugar = this.lugar ? { x: this.lugar.x + (alvo.x - this.lugar.x) * k, y: this.lugar.y + (alvo.y - this.lugar.y) * k } : alvo;
		}
		if (this.lugar) this.quadro(g, this.lugar.x, this.lugar.y, s2, agora, dt, this.alvos.size > 1 ? `${this.alvos.size} monstros` : '', fn);
	}

	/** O placar grande: total, golpes e maior golpe, e a linha do grupo. */
	quadro(k, x, y, s, agora, dt, extra, fn) {
		const c = dano.cfg, a = c.opac / 100 * some(agora - k.t, c.dur), p = Math.max(0, 1 - (agora - k.meu) / 140), px = v => Math.max(7, Math.round(v * s));
		k.conta += (k.v - k.conta) * Math.min(1, dt / 45);
		if (k.v - k.conta < k.v * 0.0005) k.conta = k.v;
		fn(texto(Math.floor(k.conta)), CORES[k.crit && p > 0 ? 'crit' : 'dano'], px(24), x, y - 14 * s, 1 + (k.crit ? 0.12 : 0.04) * p, a, 0);
		fn(`${k.n} ${k.n === 1 ? 'golpe' : 'golpes'}`, CORES.dano, px(10), x - 4 * s, y + 8 * s, 1, a, -1);
		fn(`máx ${texto(Math.floor(k.max))}`, CORES.crit, px(10), x + 4 * s, y + 8 * s, 1, a, 1);
		const baixo = [extra, k.g ? `Grupo ${texto(Math.floor(k.g))}` : ''].filter(Boolean).join(' · ');
		if (this.dpsTxt && (k === this.geral || k === this.foco)) fn(this.dpsTxt, CORES.dps, px(11), x, y - 36 * s, 1, a, 0);
		if (baixo) fn(baixo, CORES.grupo, px(9), x, y + 21 * s, 1, a * (c.grupo === 'discreto' ? 0.5 + c.gopac / 200 : 1), 0);
	}
}

/** O texto em branco com contorno preto, no tamanho pedido (a cor entra multiplicando, e o contorno continua preto). */
export function glifo(txt, px) {
	if (txt === BRILHO) return raios(px);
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

/** O brilho do crítico no leque: oito riscos em volta do número. */
function raios(px) {
	const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
	canvas.width = Math.ceil(px * 1.5);
	canvas.height = px;
	ctx.translate(canvas.width / 2, px / 2);
	ctx.scale(1.5, 1);
	ctx.strokeStyle = '#fff';
	ctx.lineWidth = px / 28;
	ctx.lineCap = 'round';
	for (let i = 0; i < 8; i++) {
		const g = (i + 0.5) * Math.PI / 4;
		ctx.beginPath();
		ctx.moveTo(Math.cos(g) * px * 0.36, Math.sin(g) * px * 0.36);
		ctx.lineTo(Math.cos(g) * px * 0.47, Math.sin(g) * px * 0.47);
		ctx.stroke();
	}
	return canvas;
}

// ---------------------------------------------------------------- entrada: os golpes
const areas = new Map();     // unidade de skill no chão -> dono
const cena = new Cena();     // os alvos são as entidades do mapa
cena.dps = () => { const m = globalThis.__dpsMeter; return m?.isOn() ? m.dpsShown() : null; };
const alturas = new WeakMap();
let espera = [];             // números que ainda não chegaram na hora
let lote = null;

export function area(unidade, dono) {
	areas.delete(unidade);
	areas.set(unidade, dono);
	if (areas.size > 3000) areas.delete(areas.keys().next().value);
}
/** Dono de uma magia ou armadilha no chão (#1729): o golpe dela chega com o número da unidade. O Medidor de DPS pergunta pela ponte. */
globalThis.__donoDaArea = id => areas.get(id) ?? id;
/** Começo de um pacote de golpe: os próximos números são de `id` (personagem, monstro ou área de skill). */
export function de(id) {
	fecha();
	const src = areas.get(id) ?? id;
	lote = { src, meu: [Session.Entity?.GID, Session.homunId, Session.mercId].includes(src), golpes: [], totais: [] };
}

/** Recebe o que iria para o Damage.add. Devolve false no visual clássico (o client desenha). */
export function add(valor, entity, tick, arma, type, cor) {
	if (dano.cfg.visual === 'classico') return false;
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
	cena.limpa();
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
function altura(entity, pe) {
	const r = entity.boundingRect, h = r && Number.isFinite(r.y1) && r.y1 < pe ? lim(pe - r.y1, [30, 420]) : 0;
	let alt = alturas.get(entity);
	if (!alt) alt = h || 70;
	else if (h) alt += (h - alt) * (h > alt ? 0.2 : 0.02);
	alturas.set(entity, alt);
	return alt;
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
			cena.cai(g.entity, g.n, tick);
		}
		espera = falta;
	}
	if (cena.vazia) return;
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
	const vistos = new Map(); // a mesma entidade é pedida mais de uma vez por quadro
	const onde = entity => {
		if (vistos.has(entity)) return vistos.get(entity);
		const pos = entity.position;
		vec4.set(ponto, pos[0] + 0.5, -pos[2], pos[1] + 0.5, 1); // como o Project do SpriteRenderer.vs
		vec4.transformMat4(ponto, ponto, mvp);
		let em = null;
		if (ponto[3] > 0.0001) {
			const pe = (0.5 - ponto[1] / ponto[3] * 0.5) * H;
			// chefe alto com a cabeça fora da tela: os números descem até caber
			em = { x: (ponto[0] / ponto[3] * 0.5 + 0.5) * W, y: Math.max(pe - altura(entity, pe) - 10, Math.min(pe, 120)) };
		}
		vistos.set(entity, em);
		return em;
	};
	cena.passo(tick, onde, W, (txt, cor, px, x, y, escala, a, lado) => {
		if (a <= 0) return;
		const t = textura(gl, txt, Math.max(1, Math.round(px * k)), tick), w = t.w / k * escala, h = t.h / k * escala;
		// no pixel inteiro, senão a letra pequena borra
		const l = Math.round((x + (lado - 1) * w / 2) * k) / k, b = Math.round((y + h / 2) * k) / k;
		if (l > W || l + w < 0 || b < 0 || b - h > H) return;
		gl.bindTexture(gl.TEXTURE_2D, t.tex);
		// o canvas sobe com a primeira linha em v = 0: a altura do retângulo é para baixo
		gl.uniform4f(prog.uniform.uRect, l / W * 2 - 1, 1 - (b - h) / H * 2, w / W * 2, -h / H * 2);
		gl.uniform4f(prog.uniform.uCor, cor[0] / 255, cor[1] / 255, cor[2] / 255, a);
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	});
	gl.disableVertexAttribArray(prog.attribute.aPosition);
}
/** Só leitura, para conferir pelo tools/jogo.mjs. */
globalThis.__danoDiag = () => ({ cfg: { ...dano.cfg }, alvos: cena.palcos.size, numeros: [...cena.palcos.values()].reduce((t, p) => t + [...p.faixas, ...p.arcos].reduce((s, f) => s + f.length, 0), 0),
	placares: cena.contas.size, area: cena.area, geral: { ...cena.geral }, esperando: espera.length, texturas: texturas.size });
export default { add, de, area, free, render };
