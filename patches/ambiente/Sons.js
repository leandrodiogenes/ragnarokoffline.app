/**
 * Renderer/Ambiente/Sons.js — os sons da chuva e da tempestade (#1908). O Ambiente.js chama; aqui não há nada de desenho.
 * Arquivos escolhidos pelo usuário (Pixabay: Dragon Studio e SoundReality), cortados por scripts/ambiente-sons.py.
 *
 *   Sons.ouve({ geral, chuva, raio, O })         a cada quadro. geral: o volume de tudo (0 cala); chuva e raio: a força do tempo, que já muda
 *                                                aos poucos; O: as opções (som, somT, somR, de 0 a 100)
 *   Sons.trovao()                                sorteia e toca um trovão. Devolve { longe (0 em cima, 1 longe), em (a hora do clarão, em performance.now),
 *                                                golpes: [[segundo, força], ...] }: o clarão pisca em cada golpe, junto com o som (o que cai longe chega até meio segundo depois). Todo trovão que se ouve tem clarão
 *   Sons.passo(chao, volume, { corte, tom, lado })   um passo sorteado de 'madeira', 'pedra', 'areia' ou 'cascalho' (Passos.js); não passa pelo `geral`
 *   Sons.cala()                                  saiu do mapa: some em instantes, e volta sozinho no próximo `ouve`
 *
 * - São duas camadas que tocam juntas, e só o volume muda: chuva e tempestade. A passagem de uma para outra mantém a soma igual (cosseno e seno), sem buraco nem pulo.
 * - Cada arquivo só é aberto quando o tempo pede; enquanto a tempestade carrega, a chuva continua. Dez segundos de silêncio param o áudio de vez.
 */
import chuvaUrl from './sons/chuva.ogg';
import tempestadeUrl from './sons/tempestade.ogg';
import madeiraUrl from './sons/passos-madeira.ogg';
import pedraUrl from './sons/passos-pedra.ogg';
import areiaUrl from './sons/passos-areia.ogg';
import cascalhoUrl from './sons/passos-cascalho.ogg';
import t1 from './sons/trovao1.ogg';
import t2 from './sons/trovao2.ogg';
import t3 from './sons/trovao3.ogg';
import t4 from './sons/trovao4.ogg';
import t5 from './sons/trovao5.ogg';
import t6 from './sons/trovao6.ogg';

const SOBRA = .25, PASSA = 1.3;   // sobra de cada ponta do arquivo (ambiente-sons.py); tempo da passagem entre as camadas, somado ao do próprio clima
const TROVOES = [t1, t2, t3, t4, t5, t6], SECO = 1;   // o segundo é um estalo curto: só serve perto
// os golpes de cada trovão, em segundos e força, medidos na onda (ambiente-sons.py corta no estalo): é o desenho do clarão
const GOLPES = [[[0, 1], [.25, .7], [.6, .4]], [[0, 1], [.3, .8]], [[0, .9], [.43, 1]], [[0, .4], [.15, 1], [.5, .8], [1.2, .9], [1.75, .7], [2.35, .4]], [[0, 1], [.2, .7]], [[0, .6], [.4, 1], [2.5, .5]]];
const DEMORA = .45;   // segundos entre o clarão e o trovão mais distante: o real seria de vários, mas parece desencontro (pedido do usuário)
const PASSOS = { madeira: [madeiraUrl, 7], pedra: [pedraUrl, 8], areia: [areiaUrl, 8], cascalho: [cascalhoUrl, 8] }, ESPACO = .5;   // cada arquivo tem N passos, um a cada meio segundo
const CAMADAS = { chuva: chuvaUrl, tempestade: tempestadeUrl };

let A = null, para = 0, saco = [], ultimo = -1;
const lim = (v, a, b) => Math.min(Math.max(v, a), b);
function abre() {
	const c = new AudioContext(), g = c.createGain(), trovoes = c.createGain();
	g.gain.value = 0; trovoes.gain.value = 0;
	g.connect(c.destination); trovoes.connect(g);
	A = { c, g, trovoes, camadas: {}, estalos: null, quer: new Map(), pes: {} };
}
const le = async url => A.c.decodeAudioData(await (await fetch(url)).arrayBuffer());
/** Leva o volume até `v` sem pulo; só mexe quando o alvo muda. */
function vai(nome, param, v, tempo) {
	if (Math.abs((A.quer.get(nome) ?? -1) - v) < .002) return;
	A.quer.set(nome, v);
	param.setTargetAtTime(v, A.c.currentTime, tempo);
}
function camada(nome) {
	const k = A.camadas[nome] ||= { pronta: false, v: null };
	if (k.v) return k;
	k.v = A.c.createGain(); k.v.gain.value = 0; k.v.connect(A.g);
	le(CAMADAS[nome]).then(b => {
		const s = A.c.createBufferSource();
		s.buffer = b; s.loop = true; s.loopStart = SOBRA; s.loopEnd = b.duration - SOBRA;
		s.connect(k.v); s.start(0, SOBRA + Math.random() * (b.duration - SOBRA * 2));
		k.pronta = true;
	}).catch(erro => console.warn('[Ambiente] som', nome, erro));
	return k;
}
function dorme(ms) { para ||= setTimeout(() => { para = 0; A?.c.suspend().catch(() => {}); }, ms); }

const Sons = {
	ouve({ geral, chuva, raio, O }) {
		const quer = geral > 0 && chuva > 0 && (O.som > 0 || raio > 0 && (O.somT > 0 || O.somR > 0));
		if (!A) { if (!quer) return; abre(); }
		if (quer) {
			clearTimeout(para); para = 0;
			if (A.c.state === 'suspended') A.c.resume().catch(() => {});
		} else dorme(10000);
		if (quer && O.som > 0) camada('chuva');
		if (quer && raio > 0) { if (O.somT > 0) camada('tempestade'); if (O.somR > 0 && !A.estalos) { A.estalos = []; A.faltam = TROVOES.length; TROVOES.forEach((u, i) => le(u).then(b => { A.estalos[i] = b; }).catch(() => {}).finally(() => { A.faltam--; })); } }
		const k = A.camadas, mix = (k.tempestade?.pronta || !O.somT ? lim(raio, 0, 1) : 0) * Math.PI / 2, forca = lim(chuva / .6, 0, 1.25) ** .7;
		vai('geral', A.g.gain, geral, .35);
		if (k.chuva) vai('chuva', k.chuva.v.gain, O.som / 100 * forca * Math.cos(mix), PASSA);
		if (k.tempestade) vai('tempestade', k.tempestade.v.gain, O.somT / 100 * forca * Math.sin(mix), PASSA);
		vai('trovoes', A.trovoes.gain, O.somR / 100 * lim(raio * 1.5, 0, 1), PASSA);
	},
	/** Ainda abrindo os trovões: o raio espera, para não cair mudo. */
	abrindo: () => Boolean(A?.estalos && A.faltam > 0),
	trovao() {
		if (!saco.length) { saco = TROVOES.map((_, i) => i).sort(() => Math.random() - .5); if (saco.at(-1) === ultimo) saco.reverse(); }   // passa pelos seis antes de repetir
		const i = ultimo = saco.pop(), longe = Math.random() * (i === SECO ? .35 : 1), ritmo = .88 + Math.random() * .22, atraso = this.toca(i, longe, ritmo);
		return { longe, em: performance.now() + atraso * 1000, golpes: GOLPES[i].map(([t, f]) => [t / ritmo, f]) };
	},
	/** Longe: mais baixo, abafado e um instante depois do clarão (DEMORA). O tom e o lado mudam um pouco a cada vez. Devolve em quanto tempo sai o clarão. */
	toca(i, longe, ritmo) {
		const b = A?.estalos?.[i];
		if (!b || A.c.state !== 'running') return 0;
		const c = A.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), lado = c.createStereoPanner();
		s.buffer = b; s.playbackRate.value = ritmo;
		f.type = 'lowpass'; f.frequency.value = 15000 * .055 ** longe; f.Q.value = .3;
		g.gain.value = (1 - .62 * longe) * (.8 + Math.random() * .2);
		lado.pan.value = (Math.random() - .5) * 1.3;
		s.connect(f).connect(g).connect(lado).connect(A.trovoes); s.start(c.currentTime + .02 + longe * DEMORA);
		return .02 + lim(c.outputLatency || c.baseLatency || 0, 0, .4);   // fone sem fio atrasa o som: o clarão espera por ele
	},
	passo(chao, volume, { corte = 0, tom = 1, lado = 0 } = {}) {
		if (!A) abre();
		const k = A.pes[chao] ||= { b: null, ultimo: -1 }, [url, n] = PASSOS[chao], c = A.c;
		if (!k.pedido) { k.pedido = true; le(url).then(b => { k.b = b; }).catch(erro => console.warn('[Ambiente] passo', chao, erro)); }
		clearTimeout(para); para = 0; dorme(10000);   // o `ouve` só olha o tempo: quem anda no sol também mantém o áudio acordado
		if (c.state === 'suspended') c.resume().catch(() => {});
		if (!k.b || c.state !== 'running') return;
		let i = Math.random() * (n - 1) | 0;
		if (i >= k.ultimo) i++;   // nunca o mesmo duas vezes seguidas
		k.ultimo = i %= n;
		const s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner();
		s.buffer = k.b; s.playbackRate.value = tom * (.93 + Math.random() * .14);
		g.gain.value = volume * (.8 + Math.random() * .3);
		p.pan.value = lim(lado, -1, 1);
		let fim = s;
		if (corte) { fim = c.createBiquadFilter(); fim.type = 'lowpass'; fim.frequency.value = corte; s.connect(fim); }
		fim.connect(g).connect(p).connect(c.destination); s.start(0, i * ESPACO, ESPACO - .03);
		k.tocou = (k.tocou || 0) + 1;
	},
	cala() { if (!A) return; vai('geral', A.g.gain, 0, .3); dorme(2500); },
	get estado() { return A && { estado: A.c.state, quer: Object.fromEntries(A.quer), prontas: Object.keys(A.camadas).filter(n => A.camadas[n].pronta), trovoes: A.estalos?.filter(Boolean).length || 0, A }; },
};
export default Sons;
