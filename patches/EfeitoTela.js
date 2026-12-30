/**
 * UI/Components/ItemVisual/EfeitoTela.js — efeito de costume (HAT_EF_*) e pegada (FOOTPRINT_EF_*) desenhados num canvas 2D, junto do personagem (#1719).
 * No mapa quem desenha é o motor do client (WebGL); aqui é a mesma conta do CEZ2STRParticle (ClientEffect.js) para as janelas: Armário, Tecelão, Banco de itens.
 *
 *   import EfeitoTela from 'UI/Components/ItemVisual/EfeitoTela.js';
 *   EfeitoTela.info(fx)          // { fx, pegada, tipo: 'str' | 'png' | 'motor' | '', atras } ou null (o client não conhece); tipo '' = conhece, mas a tela não sabe desenhar
 *   await EfeitoTela.pronto(fx)  // carrega os arquivos; true = dá para desenhar
 *   EfeitoTela.cena(ctx, { fx, pe, dir, t, boneco })   // ctx com os pés na origem, 1 = um pixel do sprite. `boneco(ctx, anda, t)` desenha o personagem
 *   EfeitoTela.anda(pe)          // com pegada o personagem anda: o chão corre por baixo, cada pegada nasce no pé, fica presa no chão e some no tempo do jogo
 *   EfeitoTela.PARADO(fx)        // o instante que melhor mostra o efeito num card parado
 * Quem usa o personagem do CharSprite não chama a `cena`: passa `cena: { fx, pe }` ao `drawChar`, ou `fx` ao ItemVisual.thumb/turn.
 */
import Client from 'Core/Client.js';
import Str from 'Loaders/Str.js';
import Texture from 'Utils/Texture.js';
import { callHatScript, isHatEffect, whenHatScriptLoaded } from 'DB/Effects/HatEffectLoader.js';

const DIR = 'data\\texture\\effect\\';
const UNIT = 7;               // uma unidade do client em pixels do sprite: uma célula = 5 unidades = 35 px
const FLAT = .72;             // o chão visto da câmera
const TICK = 1000 / 60, STEP = 4;   // o .str anda um quadro por tick; a tela desenha um a cada 4
const RITMO = .6;             // a caminhada da janela é mais lenta que a do jogo (35 px a cada 150 ms), para o rastro caber; passo, tamanho e duração são os do jogo
const VEL = 35 / 150 * RITMO;
const W = 320, H = 360, CX = 160, CY = 280, PE = 260;   // telas de um quadro: efeito e pegada

// ---------------------------------------------------------------- o que o client sabe do efeito
const ask = (name, format, fx) => callHatScript(name, format, [Number(fx)]) || [];
const infos = new Map();
export function info(fx) {
	fx = Number(fx);
	if (infos.has(fx)) return infos.get(fx);
	const kind = ask('GetEffectType', 'd>d', fx)[0];
	if (kind === undefined) return null;   // o Lua ainda não carregou: pergunta de novo depois
	let out = null;
	if (kind === 3) out = { pegada: true, tipo: 'png', files: ask('GetFootprintPngFile', 'd>ss', fx), tam: (ask('GetFootprintPngScale', 'd>l', fx)[0] ?? 5) * 2 * UNIT, vida: (ask('GetFootprintPngDuration', 'd>d', fx)[0] ?? 10) * 1000 };
	else if (kind === 4) {
		const chao = ask('GetFootprintStrFileBottom', 'd>ss', fx), cima = ask('GetFootprintStrFileTop', 'd>ss', fx), k = ask('GetFootprintStrScale', 'd>ll', fx);
		out = { pegada: true, tipo: 'str', chao: k[0] ? chao.filter(Boolean) : [], cima: k[1] ? cima.filter(Boolean) : [], kChao: (k[0] || 0) * UNIT, kCima: (k[1] || 0) * UNIT, alto: (ask('GetFootprintStrTopHeight', 'd>l', fx)[0] || 0) * UNIT };
	} else if (isHatEffect(fx)) {
		const file = ask('GetHatEfResName', 'd>s', fx)[0], motor = ask('GetHatEffectID', 'd>d', fx)[0] || 0, atras = !!ask('IsRenderBeforeCharacter', 'd>b', fx)[0];
		const lado = file && /strangelights|superstar/i.test(file) ? 5 : file && /ljosalfar/i.test(file) ? 8 : 0;   // hatOffsetX, em Ez2ScreenEffect.js
		// altura: a do nome (18) menos 7, mais a do efeito, a partir dos pés
		if (file) out = { pegada: false, tipo: 'str', file, atras, x: ((ask('GetHatEfPosX', 'd>l', fx)[0] || 0) + lado) * UNIT, y: -(11 + (ask('GetHatEfPos', 'd>l', fx)[0] || 0)) * UNIT };
		else out = { pegada: false, tipo: MOTOR.has(motor) ? 'motor' : '', motor, atras };
	}
	if (out?.pegada) {
		out.passo = Math.sqrt(ask('GetFootprintStride', 'd>l', fx)[0] || 50) * UNIT;   // o client compara a distância ao quadrado
		out.vao = (ask('GetFootprintStrGap', 'd>l', fx)[0] ?? 1) * UNIT;
	}
	if (out) out.fx = fx;
	infos.set(fx, out);
	return out;
}
const lua = new Promise(resolve => { whenHatScriptLoaded(resolve); });

// ---------------------------------------------------------------- arquivos
/** Imagem pronta num canvas (bmp, jpg, png ou tga; o magenta vira transparente), ou null. Lê o arquivo cru: não passa pela memória de vídeo do mapa. */
const image = path => new Promise(resolve => {
	const fail = () => resolve(null);
	Client.getRawFile(path, data => { if (!data) return fail(); Texture.load(/\.tga$/i.test(path) ? data : URL.createObjectURL(new Blob([data])), function (ok) { resolve(ok ? this : null); }); }, fail);
});
const textures = new Map(), strs = new Map(), pics = new Map();
/** Textura em dois jeitos: `base` (só o preto puro some) e `luz` (o que soma luz: o brilho vira a transparência). */
function prepare(img) {
	const make = fn => {
		const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
		const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
		const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
		for (let i = 0; i < p.length; i += 4) fn(p, i);
		x.putImageData(d, 0, 0);
		return c;
	};
	return {
		w: img.width, h: img.height, tint: new Map(),
		base: make((p, i) => { if (!(p[i] | p[i + 1] | p[i + 2])) p[i + 3] = 0; }),
		luz: make((p, i) => { const m = Math.max(p[i], p[i + 1], p[i + 2]); if (m < 8) { p[i + 3] = 0; return; } const k = 255 / m; p[i] *= k; p[i + 1] *= k; p[i + 2] *= k; p[i + 3] = p[i + 3] * m / 255; }),
	};
}
function texture(folder, name) {
	const key = folder + name;
	if (!textures.has(key)) textures.set(key, image(DIR + key).then(i => i || (folder ? image(DIR + name) : null)).then(i => (i ? prepare(i) : null)));
	return textures.get(key);
}
function loadStr(file) {
	if (!strs.has(file)) strs.set(file, (async () => {
		const data = await new Promise(resolve => Client.getRawFile(DIR + file, resolve, () => resolve(null)));
		if (!data) return null;
		const s = new Str(data, ''), folder = file.replace(/[^\\/]*$/, '');
		const clips = await Promise.all(s.layers.map(async l => ({ keys: l.animations, tex: await Promise.all(l.texname.map(n => texture(folder, n.slice(DIR.length)))) })));
		return { file, last: Math.max(1, s.maxKey), clips };
	})().catch(error => { console.warn('[EfeitoTela]', file, error); return null; }));
	return strs.get(file);
}
const loads = new Map();
export function pronto(fx) {
	fx = Number(fx);
	if (!loads.has(fx)) loads.set(fx, lua.then(async () => {
		const e = info(fx);
		if (!e?.tipo) return false;
		if (e.tipo === 'motor') { if (e.motor === 1013) pics.set('petala', await texture('', 'cherry_circle.bmp')); return true; }
		if (e.tipo === 'png') { e.img = await Promise.all(e.files.map(f => image(DIR + f))); return e.img.some(Boolean); }
		if (!e.pegada) { e.str = await loadStr(e.file); return !!e.str; }
		e.sChao = (await Promise.all(e.chao.map(loadStr))).filter(Boolean);
		e.sCima = (await Promise.all(e.cima.map(loadStr))).filter(Boolean);
		return !!(e.sChao.length || e.sCima.length);
	}).then(ok => { const e = info(fx); if (e) e.ok = ok; return ok; }));
	return loads.get(fx);
}

// ---------------------------------------------------------------- um quadro do .str (calculateAnimation, em StrEffect.js)
function pose(c, f) {
	let from = -1, to = -1, last = 0, lastSource = 0;
	c.keys.forEach((k, i) => {
		if (k.frame <= f) { if (k.type === 0) from = i; else if (k.type === 1) to = i; }
		last = Math.max(last, k.frame);
		if (k.type === 0) lastSource = Math.max(lastSource, k.frame);
	});
	if (from < 0 || (to < 0 && last < f)) return null;
	const a = c.keys[from], b = c.keys[to];
	const still = to !== from + 1 || b.frame !== a.frame;
	if (still && b && lastSource <= a.frame) return null;
	const d = still ? 0 : f - a.frame, v = (x, y) => x + (still ? 0 : y * d), n = Math.max(1, c.tex.length);
	const ani = still ? a.aniframe : { 1: a.aniframe + b.aniframe * d, 2: Math.min(a.aniframe + b.delay * d, n - 1), 3: (a.aniframe + b.delay * d) % n, 4: (((a.aniframe - b.delay * d) % n) + n) % n }[b.anitype] ?? 0;
	return { src: a.srcalpha, dst: a.destalpha, tex: c.tex[Math.max(0, Math.min(n - 1, Math.trunc(ani)))], pos: [v(a.pos[0], b?.pos[0]), v(a.pos[1], b?.pos[1])], xy: Array.from(a.xy, (x, i) => v(x, b?.xy[i])), angle: v(a.angle, b?.angle), color: Array.from(a.color, (x, i) => v(x, b?.color[i])) };
}
/** Textura com a cor do quadro (em 16 tons por canal, para reaproveitar). */
function tinted(tex, light, color) {
	const q = color.slice(0, 3).map(x => Math.round(Math.max(0, Math.min(1, x)) * 15)), base = light ? tex.luz : tex.base;
	if (q.every(x => x === 15)) return base;
	const key = `${light ? 'l' : 'b'}${q}`;
	let c = tex.tint.get(key);
	if (!c) {
		if (tex.tint.size > 24) tex.tint.clear();
		c = document.createElement('canvas'); c.width = tex.w; c.height = tex.h;
		const x = c.getContext('2d');
		x.drawImage(base, 0, 0);
		x.globalCompositeOperation = 'multiply'; x.fillStyle = `rgb(${q.map(n => n * 17)})`; x.fillRect(0, 0, c.width, c.height);
		x.globalCompositeOperation = 'destination-in'; x.drawImage(base, 0, 0);
		tex.tint.set(key, c);
	}
	return c;
}
function quad(x, img, [ax, bx, cx, dx], [ay, by, cy, dy]) {
	const w = img.width, h = img.height, m = x.getTransform();
	const tri = (ox, oy, ux, uy, vx, vy, clip) => {   // a imagem inteira levada a um canto e dois lados
		x.save();
		if (clip) { x.beginPath(); x.moveTo(...clip[0]); x.lineTo(...clip[1]); x.lineTo(...clip[2]); x.clip(); }
		x.transform((ux - ox) / w, (uy - oy) / w, (vx - ox) / h, (vy - oy) / h, ox, oy);
		x.drawImage(img, 0, 0);
		x.restore();
	};
	if (Math.abs(ax + cx - bx - dx) + Math.abs(ay + cy - by - dy) < 2) tri(ax, ay, bx, by, dx, dy);
	else {   // não é um paralelogramo: dois triângulos
		tri(ax, ay, bx, by, dx, dy, [[ax, ay], [bx, by], [dx, dy]]);
		tri(bx + dx - cx, by + dy - cy, bx, by, dx, dy, [[bx, by], [cx, cy], [dx, dy]]);
	}
	x.setTransform(m);
}
function drawFrame(x, s, f, ox, oy, scale, flat) {
	for (const c of s.clips) {
		if (!c.keys.length || !c.tex.length) continue;
		const p = pose(c, f);
		if (!p?.tex || p.color[3] <= 0) continue;
		const r = p.angle * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r), xs = [], ys = [];
		for (let i = 0; i < 4; i++) {
			const px = p.xy[i], py = p.xy[i + 4];
			xs.push(ox + (px * cos - py * sin + p.pos[0] - 320) * scale);
			ys.push(oy + (px * sin + py * cos + p.pos[1] - 240) * scale * flat);
		}
		const light = p.dst !== 6;   // tudo o que não é a mistura comum soma luz
		x.globalAlpha = Math.min(1, p.color[3]);
		x.globalCompositeOperation = light ? 'lighter' : 'source-over';
		quad(x, tinted(p.tex, light, p.color), xs, ys);
	}
	x.globalAlpha = 1;
	x.globalCompositeOperation = 'source-over';
}
/** Quadros já desenhados: várias telas mostram o mesmo efeito, e cada pegada do rastro repete os mesmos quadros. */
const frames = new Map(), MAX_FRAMES = 120;
function frame(s, n, w, h, ox, oy, scale, flat) {
	const key = `${s.file}|${n}|${scale}|${flat}`;
	let c = frames.get(key);
	if (c) { frames.delete(key); frames.set(key, c); return c; }
	c = document.createElement('canvas'); c.width = w; c.height = h;
	drawFrame(c.getContext('2d'), s, n * STEP, ox, oy, scale, flat);
	frames.set(key, c);
	if (frames.size > MAX_FRAMES) frames.delete(frames.keys().next().value);
	return c;
}

// ---------------------------------------------------------------- efeitos embutidos no motor: imitados a partir do código deles
/** GetHatEffectID que a tela sabe imitar: bolhas (GumgangBubbles), brilho verde (DoubleRing), choque azul (TwinkleRing), pétalas (ActorQuadEffects) e os que mexem no corpo (Body). */
const MOTOR = new Set([254, 418, 680, 1122, 1013, 1004, 1065, 421]);
function glow(x, cx, cy, r, rgb, a) {
	const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
	g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
	x.fillStyle = g; x.fillRect(cx - r, cy - r, 2 * r, 2 * r);
}
function motor(x, id, t, front) {
	x.save();
	x.globalCompositeOperation = 'lighter';
	if (id === 254 || id === 418) for (let r = 0, n = id === 254 ? 4 : 2; r < n; r++) for (let i = 0; i < 4; i++) {
		const a = t / 700 * (r % 2 ? -1 : 1) + i * Math.PI / 2 + r * .8, z = Math.sin(a);
		if (z > 0 === front) glow(x, Math.cos(a) * 34, -14 - r * (id === 254 ? 19 : 34) + z * 9, 10, id === 254 ? '110,160,255' : '255,100,100', .85);
	}
	if (id === 680 && front) for (let i = 0; i < 14; i++) { const l = (t / 1400 + i * .37) % 1; glow(x, Math.sin(i * 7.3) * 30, 4 - l * 58, 5 - l * 2, '60,255,60', 1 - l); }
	if (id === 1122) for (let i = 0; i < 10; i++) {
		const a = i / 10 * 2 * Math.PI + t / 2600, z = Math.sin(a), h = 26 + 10 * Math.sin(t / 260 + i), px = Math.cos(a) * 34, py = z * 13;
		if (z > 0 !== front) continue;
		const g = x.createLinearGradient(0, py, 0, py - h);
		g.addColorStop(0, 'rgba(70,130,255,.6)'); g.addColorStop(1, 'rgba(70,130,255,0)');
		x.fillStyle = g; x.fillRect(px - 9, py - h, 18, h);
	}
	const petal = pics.get('petala');
	if (id === 1013 && front && petal) for (let i = 0; i < 16; i++) { const l = (t / 4200 + i * .173) % 1; x.globalAlpha = Math.min(1, (1 - l) * 3); x.drawImage(petal.luz, Math.sin(i * 5.1 + t / 1500) * 40 - 5, -120 + l * 128, 10, 10); }
	x.restore();
}
const stand = document.createElement('canvas');
stand.width = stand.height = 400;
/** O personagem inteiro transparente, tingido ou menor. */
function ghost(x, boneco, { dx = 0, k = 1, a = 1, tint = '' }) {
	const c = stand.getContext('2d');
	c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, 400, 400);
	c.translate(200, 300);
	boneco(c);
	c.setTransform(1, 0, 0, 1, 0, 0);
	if (tint) { c.globalCompositeOperation = 'source-atop'; c.fillStyle = tint; c.fillRect(0, 0, 400, 400); }
	x.save(); x.globalAlpha = a; x.drawImage(stand, dx - 200 * k, -300 * k, 400 * k, 400 * k); x.restore();
}

// ---------------------------------------------------------------- a caminhada
/** Para onde o chão corre, por direção do personagem (0 = de frente, andando para quem olha). */
const BACK = [[0, -1], [.71, -.71], [1, 0], [.71, .71], [0, 1], [-.71, .71], [-1, 0], [-.71, -.71]];
const floor = document.createElement('canvas');
floor.width = 360; floor.height = 260;
/** Piso quadriculado que corre com o passo, só o bastante para ler o movimento; some nas bordas. */
function ground(x, dir, t) {
	const c = floor.getContext('2d'), [bx, by] = BACK[dir], d = t * VEL, cell = 35, mod = n => ((n % cell) + cell) % cell;
	c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, 360, 260);
	c.translate(180, 130); c.scale(1, FLAT);
	c.strokeStyle = 'rgba(140,150,180,.55)'; c.lineWidth = 1; c.beginPath();
	for (let n = -210 + mod(bx * d); n < 210; n += cell) { c.moveTo(n, -190); c.lineTo(n, 190); }
	for (let n = -210 + mod(by * d); n < 210; n += cell) { c.moveTo(-190, n); c.lineTo(190, n); }
	c.stroke();
	const g = c.createRadialGradient(0, 0, 10, 0, 0, 150);
	g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
	c.globalCompositeOperation = 'destination-in'; c.fillStyle = g; c.fillRect(-190, -190, 380, 380);
	x.drawImage(floor, -180, -130);
}
/** As pegadas: uma a cada passo, do lado de um pé e do outro, presas no chão que corre. `part`: 'chao' ou 'cima'. */
function trail(x, e, dir, t, part) {
	const [bx, by] = BACK[dir], every = e.passo / VEL, far = 320;
	for (let k = Math.floor(t / every); k >= 0; k--) {
		const age = t - k * every, d = age * VEL, side = k % 2 ? 1 : -1;
		if (d > far) break;
		const px = bx * d - by * side * e.vao, py = (by * d + bx * side * e.vao) * FLAT;
		if (e.tipo === 'png') {
			const img = part === 'chao' && e.img?.[k % 2];
			if (!img || age > e.vida) continue;
			x.save(); x.globalAlpha = 1 - age / e.vida; x.translate(px, py); x.scale(1, FLAT); x.rotate(Math.atan2(-by, -bx) + Math.PI / 2);
			x.drawImage(img, -e.tam / 2, -e.tam / 2, e.tam, e.tam); x.restore();
			continue;
		}
		const list = part === 'chao' ? e.sChao : e.sCima, s = list?.[k % list.length], n = Math.floor(age / TICK / STEP);
		if (!s || n * STEP >= s.last) continue;
		const c = part === 'chao' ? frame(s, n, PE, PE, PE / 2, PE / 2, e.kChao, FLAT) : frame(s, n, PE, PE, PE / 2, PE / 2, e.kCima, 1);
		x.drawImage(c, px - PE / 2, py - PE / 2 - (part === 'cima' ? e.alto : 0));
	}
}
export const anda = pe => !!pe && !!info(pe)?.pegada;

export function cena(x, { fx = 0, pe = 0, dir = 0, t = 0, boneco }) {
	const e = fx ? info(fx) : null, p = pe ? info(pe) : null, walks = !!p?.pegada;
	if (e) pronto(fx);
	if (p) pronto(pe);
	const eu = c => boneco(c, walks, walks ? t * RITMO : t);
	const strNow = () => { const s = e.str; if (s) x.drawImage(frame(s, Math.floor(t / TICK / STEP) % Math.ceil(s.last / STEP), W, H, CX, CY, 1, 1), e.x - CX, e.y - CY); };
	if (walks) { ground(x, dir, t); trail(x, p, dir, t, 'chao'); trail(x, p, dir, t, 'cima'); }
	if (e?.tipo === 'str' && e.atras) strNow();
	if (e?.tipo === 'motor') motor(x, e.motor, t, false);
	const id = e?.tipo === 'motor' ? e.motor : 0;
	if (id === 1004) for (const [dx, a] of [[-26, .28], [26, .28], [-14, .45], [14, .45]]) ghost(x, eu, { dx: dx * (1 + .15 * Math.sin(t / 300)), a, tint: 'rgba(30,20,60,.65)' });
	if (id === 1065) ghost(x, eu, { tint: 'rgba(255,255,255,.62)' }); else if (id === 421) ghost(x, eu, { k: .55 }); else eu(x);
	if (e?.tipo === 'str' && !e.atras) strNow();
	if (e?.tipo === 'motor') motor(x, e.motor, t, true);
}

/** Instante do card parado: o meio da animação; na pegada, com o rastro já formado. */
export function PARADO(fx) {
	const e = info(fx);
	return e?.pegada ? Math.max(900, e.passo / VEL * 3.4) : e?.str ? e.str.last * TICK / 2 : 900;
}
const tops = new Map();
/** Até onde o efeito sobe acima dos pés, em pixels (para o card abrir espaço): medido uma vez, no instante parado. */
export function altura(fx) {
	const e = info(fx);
	if (!e?.str || e.pegada) return 0;
	if (!tops.has(fx)) {
		const c = frame(e.str, Math.floor(e.str.last / 2 / STEP), W, H, CX, CY, 1, 1), p = c.getContext('2d').getImageData(0, 0, W, H).data;
		let i = 3;
		while (i < p.length && p[i] < 24) i += 4;
		tops.set(fx, i < p.length ? CY - Math.floor((i >> 2) / W) - e.y : 0);
	}
	return tops.get(fx);
}

const EfeitoTela = { info, pronto, cena, anda, PARADO, altura, lua };
export default EfeitoTela;
