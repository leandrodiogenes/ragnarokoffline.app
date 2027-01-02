/**
 * Renderer/Ambiente/Passos.js — o som dos passos conforme o chão (#1924, experimental) e os pássaros dos mapas que não têm (arpg_hub).
 *
 *   Passos.anda({ mapa, grama, neve, volume })   a cada quadro: quem encostou o pé no chão desde o quadro de antes faz barulho
 *   Passos.texturas(mapa)                        para conferir: cada textura do mapa com o chão que ela vale
 *   Passaros.entra(nome, mapa) · canta(pode) · sai()
 *
 * - O pé encosta a cada meia volta da animação de andar, que o client avança pela distância (`walk._motionPhase`, EntityRender.js): som e desenho ficam
 *   juntos em qualquer velocidade.
 * - O chão sai do nome da textura, em coreano (`CHAO`, do mais certo ao mais vago). Grama só onde o ponto é verde (Grama.js). Dentro da água, silêncio.
 * - Os pássaros são os do prt_fild08 e seguem o volume de efeitos do jogo, como o som de qualquer mapa: só de dia, sem chuva e sem neve.
 */
import EntityManager from 'Renderer/EntityManager.js';
import Session from 'Engine/SessionStorage.js';
import SoundManager from 'Audio/SoundManager.js';
import Sons from './Sons.js';
import { temGrama } from './gramas.js';

const CHAO = [
	['neve', /눈|얼음|snow|xmas_|ice_/i], ['pedra', /절벽|cliff/i], ['madeira', /나무|마루|목재|판자|갑판|wood/i], ['areia', /모래|사막|맨땅|sand|beach/i], ['grama', /초원|풀|잔디|숲|들판|grass/i],
	['cascalho', /언덕|자갈|동굴|광산|바위|rock|cave|mine/i], ['terra', /흙|일본바닥|dirt|soil/i],
	['pedra', /도시|블럭|벽돌|성내|대리석|타일|마을|도로|계단|바닥|돌|내부|inarch|bot|floor|tile|block|stone|road|street|backside|black/i],
];
// arquivo, força e corte dos agudos (Hz), tom. Grama, terra e neve são os mesmos passos de areia e de cascalho, abafados
const SOM = {
	madeira: ['madeira', .8, 0, 1], pedra: ['pedra', .7, 0, 1], cascalho: ['cascalho', .7, 0, 1], areia: ['areia', .9, 0, 1],
	terra: ['areia', .75, 3200, .92], grama: ['areia', .6, 1700, 1.08], neve: ['cascalho', .6, 1500, .8],
};
const LONGE = 9, ESCONDIDO = 0x2 | 0x4 | 0x4000;   // quantas células se ouve; escondido, invisível e de tocaia não fazem barulho
const coreano = new TextDecoder('euc-kr'), nomes = new WeakMap();   // mapa -> chão de cada textura
const tipo = n => { const t = coreano.decode(Uint8Array.from(String(n || ''), c => c.charCodeAt(0))), a = CHAO.find(c => c[1].test(t)); return temGrama(n) ? 'grama' : a ? a[0] : 'terra'; };
const tipos = m => { if (!nomes.has(m)) nomes.set(m, m.textureNames.map(tipo)); return nomes.get(m); };

const pes = new WeakMap();   // pessoa -> { meia, em }
function chao(m, grama, neve, x, y) {
	const cx = Math.floor(x / 2), cy = Math.floor(y / 2), i = cx + cy * m.width;
	if (cx < 0 || cy < 0 || cx >= m.width || cy >= m.height) return null;
	const k = tipos(m)[m.cellTexture[i]] || 'pedra', agua = m.water()?.level;
	if (agua !== undefined && m.cellHeights[i * 4] > agua + .3) return null;
	if (neve > .5) return 'neve';
	return k === 'grama' && grama.verdeEm(cx, cy) < .35 ? 'terra' : k;
}
export const Passos = {
	anda({ mapa, grama, neve, volume }) {
		const meu = Session.Entity;
		if (!volume || !meu || globalThis.__descansoClima !== undefined) return;
		const agora = performance.now();
		EntityManager.forEach(e => {
			if (e.objecttype !== e.constructor.TYPE_PC || e.action !== e.ACTION.WALK || !e.walk || e.remove_tick) return;
			const meia = Math.floor((Number(e.walk._motionPhase) || 0) / 4 + .5), p = pes.get(e);
			if (!p) { pes.set(e, { meia, em: 0, lado: 1 }); return; }
			if (meia === p.meia || agora - p.em < 170) return;
			p.meia = meia; p.em = agora; p.lado = -p.lado;
			const dx = e.position[0] - meu.position[0], d = Math.hypot(dx, e.position[1] - meu.position[1]);
			if (d > LONGE || (e !== meu && e.effectState & ESCONDIDO)) return;
			const k = SOM[chao(mapa, grama, neve, e.position[0] + .5, e.position[1] + .5)];
			if (k) Sons.passo(k[0], volume * k[1] * (e === meu ? 1 : .4 * (1 - d / LONGE)), { corte: k[2], tom: k[3], lado: p.lado * .1 + (e === meu ? 0 : dx / 14) });
		});
	},
	aqui: (m, grama, neve, p) => chao(m, grama, neve, p[0] + .5, p[1] + .5),
	texturas: m => { const n = {}; m.cellTexture.forEach(t => { if (t >= 0) n[t] = (n[t] || 0) + 1; }); return Object.entries(n).sort((a, b) => b[1] - a[1]).map(([t, q]) => [coreano.decode(Uint8Array.from(m.textureNames[t], c => c.charCodeAt(0))), q, tipos(m)[t]]); },
};

const ONDE = { arpg_hub: ['se_prtbird_02.wav', 'se_prtbird_05.wav', 'se_prtbird_02.wav'] }, PASSO = 18, ALCANCE = 20;
let bando = [], em = 0;
export const Passaros = {
	entra(nome, m) {
		const sons = ONDE[nome];
		bando = [];
		if (!sons) return;
		for (let y = PASSO / 2; y < m.height * 2; y += PASSO) for (let x = PASSO / 2; x < m.width * 2; x += PASSO) {
			bando.push({ p: [x + (Math.random() - .5) * 12, y + (Math.random() - .5) * 12], f: sons[Math.random() * sons.length | 0], prox: performance.now() + Math.random() * 7000 });
		}
	},
	canta(pode) {
		const agora = performance.now(), p = Session.Entity?.position;
		if (!bando.length) return;
		globalThis.__semPassaros = !pode;   // os três ou quatro que o mapa já tinha também se calam (Map/Sounds.js)
		if (!pode || !p || agora < em) return;
		em = agora + 250;
		for (const b of bando) {
			if (agora < b.prox || Math.hypot(b.p[0] - p[0], b.p[1] - p[1]) > ALCANCE) continue;
			b.prox = agora + 4000 + Math.random() * 7000;
			SoundManager.playPosition(b.f, b.p);
		}
	},
	sai() { bando = []; globalThis.__semPassaros = false; },
	get bando() { return bando; },
};
