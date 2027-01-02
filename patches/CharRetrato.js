/**
 * UI/Components/CharRetrato/CharRetrato.js — retrato de personagem (rosto e ombros, ou de corpo inteiro numa pose) num canvas parado, compartilhado (#1749).
 *
 *   import { pinta, lookDe } from 'UI/Components/CharRetrato/CharRetrato.js';
 *   pinta(canvas, lookDe(classe, aparencia), { w: 68, h: 56, zoom: 1, y: 0.6, nitidez: 1 });
 *     w, h     tamanho na tela, em px; o canvas é redimensionado
 *     zoom     1 = tamanho do sprite; y = altura do rosto na caixa (0 no alto, 1 embaixo)
 *     nitidez  pixels do canvas por px da tela (escala da interface × zoom do widget)
 *     pose     de corpo inteiro, no lugar do rosto: 0 em pé, 2 sentado, 8 caído (POSES do CharSprite). O chão fica na base da caixa; quem é alto
 *              demais (asas, chapéu grande) encolhe até 75% e o resto sai cortado em cima. `y` não vale (#1915)
 *   lookDe(classe, [sexo, cabelo, cor, roupa, body2, arma, escudo, baixo, topo, meio, capa, camadas])   a aparência que o servidor manda (grupo.cpp)
 *
 * Chame `pinta` quantas vezes quiser no mesmo canvas: só desenha quando a aparência ou o tamanho mudou. Trocou de chapéu, roupa ou visual do
 * Armário? A aparência é outra e o retrato novo entra quando as imagens chegam; até lá fica o de antes, sem piscar.
 * Desenha uma vez e guarda: não anima, então pode ficar na tela o tempo todo. Quer asas, chapéus e camadas se mexendo? `anda(canvas)` desenha o quadro de
 * agora num canvas que já passou por `pinta`; quem chama escolhe o ritmo (Modo descanso: 8 por segundo). Com ataque e giro, é o CharSprite.
 */
import Client from 'Core/Client.js';
import { drawChar, loadChar, makeChar, poseBox } from 'UI/Components/LegadoWindow/CharSprite.js';

const LOOK = ['sex', 'head', 'headpalette', 'bodypalette', 'body', 'weapon', 'shield', 'accessory', 'accessory2', 'accessory3', 'robe'];
export const lookDe = (job, v) => { const o = { job }; LOOK.forEach((k, i) => { o[k] = Number(v?.[i]) || 0; }); o.pile = String(v?.[LOOK.length] || ''); return o; };   // pile: camadas do Armário (#1297)

const MAX = 40;             // aparências guardadas; a mais antiga sai
const REFAZ = [1500, 3000, 6000, 12000, 30000];   // peça que atrasou (chapéu, cor do cabelo): o retrato é refeito quando ela chega
const gente = new Map();    // aparência (texto) -> { entity, pronto, carregando, rosto, folhas: Map(tamanho -> canvas), telas: Map(canvas -> opções) }
let conta = 0;

/** Tudo o que este personagem veste já está carregado? */
const PECAS = ['body', 'head', 'accessory', 'accessory2', 'accessory3', 'robe'];
const inteiro = p => PECAS.every(k => {
	const f = p.entity.files[k];
	if (!f?.spr) return !(k === 'body' || k === 'head' || p.veste.has(k));
	return !!Client.loadFile(f.spr) && !!Client.loadFile(f.act) && (!f.pal || !!Client.loadFile(f.pal));
});
/**
 * As imagens ainda estão na memória? O client larga o que passa 5 minutos sem uso, e quem não está na sua tela (descansando, em missão) cai nisso: um
 * retrato de tamanho novo desenhado nessa hora sairia em branco, e em branco ficaria guardado. Perguntar já pede de volta as que faltam.
 */
const naMemoria = p => p.entity.files.body?.spr && PECAS.every(k => {
	const f = p.entity.files[k];
	return !f?.spr || [f.spr, f.act, f.pal].map(a => !a || !!Client.loadFile(a)).every(Boolean);
});
/** Pinta todas as telas que mostram esta aparência agora. */
function repinta(chave, p) {
	for (const [canvas, o] of p.telas) if (canvas.isConnected && canvas.__retrato?.chave === chave) copia(canvas, p, o); else p.telas.delete(canvas);
}
function confere(chave, p) {
	if (inteiro(p) || p.vezes >= REFAZ.length) return;
	setTimeout(() => {
		if (gente.get(chave) !== p) return;
		p.folhas.clear();
		p.medidas.clear();
		p.rosto = null;
		repinta(chave, p);
		confere(chave, p);
	}, REFAZ[p.vezes++]);
}
function pessoa(chave, look, tam) {
	let p = gente.get(chave);
	if (p) { gente.delete(chave); gente.set(chave, p); } else {
		// sem arma nem escudo na frente do rosto
		p = { entity: makeChar({ ...look, weapon: 0, shield: 0 }, `retrato${conta++}`), pronto: false, carregando: false, rosto: null, folhas: new Map(), medidas: new Map(), telas: new Map(), tentou: 0, vezes: 0,
			veste: new Set(PECAS.filter(k => look[k] > 0)) };
		gente.set(chave, p);
		if (gente.size > MAX) gente.delete(gente.keys().next().value);
	}
	if (p.pronto && !p.folhas.has(tam) && !naMemoria(p)) { p.pronto = false; p.tentou = 0; p.vezes = 0; }
	if (!p.pronto && !p.carregando && Date.now() - p.tentou > 2000) {
		p.carregando = true;
		p.tentou = Date.now();
		loadChar(p.entity).then(ok => { p.pronto = ok; }).catch(erro => console.error('[CharRetrato]', erro)).then(() => {
			p.carregando = false;
			if (!p.pronto) return;   // a próxima chamada tenta de novo
			repinta(chave, p);
			confere(chave, p);
		}).catch(erro => console.error('[CharRetrato]', erro));
	}
	return p;
}

/** Meio do rosto, com os pés em (0, 0): a cabeça é presa na âncora do corpo, e o rosto fica 26 px acima dela, com qualquer cabelo ou chapéu. */
function rostoDe(entity) {
	const f = entity.files.body?.act, preso = (f && Client.loadFile(f))?.actions?.[0]?.animations?.[0]?.pos?.[0];
	if (preso) return [preso.x, preso.y - 26];
	const b = poseBox(entity);
	return [(b.x1 + b.x2) / 2, b.y1 + (b.y2 - b.y1) * .3];
}

/** O pedaço do personagem que cabe na caixa, de corpo inteiro e com o chão na base. Devolve a escala e a área. */
function corpoDe(entity, pose, w, h) {
	const b = poseBox(entity, pose), base = Math.min(b.y2, 14), k = Math.min(1, Math.max(.75, h / (base - b.y1)));
	// deitado, o corpo não fica em volta do pé: centra no desenho
	return [k, pose === 8 ? Math.round((b.x1 + b.x2) / 2) : 0, base - h / k / 2];
}
const id = o => `${o.w}x${o.h}/${o.zoom}/${o.y}/${o.nitidez}/${o.pose}`;
const palco = document.createElement('canvas');   // um só, reaproveitado: `anda` desenha várias vezes por segundo
function desenha(p, o, c) {
	// desenha maior, em pixels inteiros do sprite, e reduz: nem serrilhado nem borrado
	const px = Math.max(1, Math.ceil(o.zoom * o.nitidez)) * 2, W = Math.round(o.w / o.zoom * px), H = Math.round(o.h / o.zoom * px);
	const grande = palco;
	if (grande.width !== W || grande.height !== H) { grande.width = W; grande.height = H; }
	let k = 1, fx, cy;
	if (o.pose >= 0) {
		const m = id(o);
		if (!p.medidas.has(m)) p.medidas.set(m, corpoDe(p.entity, o.pose, o.w / o.zoom, o.h / o.zoom));   // medida uma vez: o corpo não pula quando a asa abre
		[k, fx, cy] = p.medidas.get(m);
	}
	else { const r = p.rosto ||= rostoDe(p.entity); fx = r[0]; cy = r[1] + (.5 - o.y) * H / px; }
	const meiaL = (W - 8) / px / k / 2, meiaA = (H - 8) / px / k / 2;
	drawChar(grande, p.entity, { action: Math.max(0, o.pose), max: px * k, box: { x1: fx - meiaL, x2: fx + meiaL, y1: cy - meiaA, y2: cy + meiaA } });
	const x = c.getContext('2d');
	x.imageSmoothingQuality = 'high';
	x.clearRect(0, 0, c.width, c.height);
	x.drawImage(grande, 0, 0, c.width, c.height);
}
function folha(p, o) {
	const chave = id(o);
	if (p.folhas.has(chave)) return p.folhas.get(chave);
	const c = document.createElement('canvas');
	c.width = Math.round(o.w * o.nitidez); c.height = Math.round(o.h * o.nitidez);
	desenha(p, o, c);
	p.folhas.set(chave, c);
	return c;
}
function copia(canvas, p, o) {
	const f = folha(p, o);
	canvas.width = f.width; canvas.height = f.height;
	canvas.getContext('2d').drawImage(f, 0, 0);
	canvas.__retrato.feito = true;
}

export function pinta(canvas, look, { w, h, zoom = 1, y = .6, nitidez = 1, pose = -1 }) {
	const chave = JSON.stringify(look), o = { w, h, zoom, y, nitidez: Math.max(1, Math.round(nitidez * 4) / 4), pose }, tam = id(o), antes = canvas.__retrato;
	if (antes?.chave === chave && antes.tam === tam && antes.feito) return;
	if (canvas.style.width !== `${w}px`) { canvas.style.width = `${w}px`; canvas.style.height = `${h}px`; }
	canvas.__retrato = { chave, tam, feito: false };
	const p = pessoa(chave, look, tam);
	p.telas.set(canvas, o);
	if (p.pronto) copia(canvas, p, o);   // senão, `pessoa` pinta quando as imagens chegarem
}
/** O quadro de agora (asas, chapéus e camadas se mexem). Sem as imagens na memória, fica o último e elas são pedidas de novo. */
export function anda(canvas) {
	const r = canvas.__retrato, p = r?.feito && gente.get(r.chave), o = p && p.telas.get(canvas);
	if (o && p.pronto && naMemoria(p)) desenha(p, o, canvas);
}
export default { pinta, anda, lookDe };
