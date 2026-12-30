import Session from 'Engine/SessionStorage.js';
import Mouse from 'Controls/MouseEventHandler.js';
import Renderer from 'Renderer/Renderer.js';
import Sound from 'Audio/SoundManager.js';
import SpriteRenderer from 'Renderer/SpriteRenderer.js';
import Damage from 'Renderer/Effects/Damage.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import DanoWindow from 'UI/Components/DanoWindow/DanoWindow.js';
import DanoNumeros, { Cena, dano, limpa, PADRAO, texto, usa } from 'Renderer/Effects/DanoNumeros.js';
import { mat4 } from 'Utils/gl-matrix.js';

const cv = document.getElementById('mapa'), gl = cv.getContext('webgl2', { alpha: false });
cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio;
Mouse.screen.width = Renderer.width = innerWidth; Mouse.screen.height = Renderer.height = innerHeight;
Renderer.gl = gl;
class Ent { static TYPE_PC = 0; static TYPE_MOB = 5; constructor(gid, type, x, y) { this.GID = gid; this.objecttype = type; this.position = [x, y, 0]; this.boundingRect = { x1: 0, y1: Infinity, x2: 0, y2: 0 }; } }
const eu = Session.Entity = new Ent(1, 0, -3, -3), amigo = new Ent(2, 0, -5, 0), mob = new Ent(10, 5, 0, 0), mob2 = new Ent(11, 5, 5, 1);
// área: T.area = quantos monstros extras levam o mesmo golpe
const extras = [[-3, 2], [2, 3], [3, -2], [-1, -3], [0.4, 0.3], [6, 3], [-6, 3], [1, 5]].map(([x, y], i) => new Ent(20 + i, 5, x, y));
const proj = mat4.create(), mv = mat4.create(), m = mat4.create();
mat4.perspective(15, innerWidth / innerHeight, 1, 1000, proj);
mat4.translate(mv, mv, [0, 0, -60]); mat4.rotateX(mv, mv, 230 * Math.PI / 180);
const T = window.T = { taxa: 7, area: 0, extras, Cena, rodando: true, tick: 1000, eu, amigo, mob, mob2, Damage, DanoNumeros, dano, usa, limpa, PADRAO, texto, DanoWindow, erros: [], ms: [] };
Sound.playPosition = () => { T.sons = (T.sons || 0) + 1; }; // sem os arquivos de som aqui
SpriteRenderer.init(gl);
const caixa = (e, alt, cor) => { // o "sprite": um retângulo na tela, e a caixa que o client calcularia
	const v = [e.position[0] + 0.5, -e.position[2], e.position[1] + 0.5, 1], o = [0, 0, 0, 0];
	for (let i = 0; i < 4; i++) o[i] = m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2] + m[12 + i];
	const x = (o[0] / o[3] * .5 + .5) * innerWidth, y = (.5 - o[1] / o[3] * .5) * innerHeight, k = devicePixelRatio;
	e.boundingRect = { x1: x - 45, x2: x + 45, y1: y - alt, y2: y };
	gl.enable(gl.SCISSOR_TEST); gl.scissor((x - 45) * k, (innerHeight - y) * k, 90 * k, alt * k); gl.clearColor(...cor, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.SCISSOR_TEST);
};
let n = 0, a = 0, b = 0;
T.golpe = (src, alvo, v, type) => { DanoNumeros.de(src); Damage.add(v, alvo, T.tick, undefined, type); };
T.quadro = dt => {
	T.tick += dt;
	if (T.taxa && T.tick - a > 1000 / T.taxa) { a = T.tick; n++; T.golpe(1, mob, n % 3 ? 140935 : 558754, n % 3 ? null : 128); if (n % 4 === 0) T.golpe(1, mob2, 19589000); for (const [i, e] of extras.slice(0, T.area).entries()) T.golpe(1, e, (n + i) % 4 ? 110000 + (n + i) * 37 % 9 * 18000 : 558754, (n + i) % 4 ? null : 128); }
	if (T.taxa && T.tick - b > 1700 / T.taxa) { b = T.tick; T.golpe(2, mob, 281870); if (n % 5 === 0) { T.golpe(10, eu, 8421); Damage.add(12000, eu, T.tick, null, 1); Damage.add(300, eu, T.tick, null, 65); Damage.add(9000, amigo, T.tick, null, 1); } }
	mat4.multiply(m, proj, mv);
	gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(.25, .38, .56, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
	SpriteRenderer.bind3DContext(gl, mv, proj, { use: false, exist: false, near: 0, far: 1, color: [1, 1, 1] }); SpriteRenderer.unbind(gl);
	for (const e of extras.slice(0, T.area)) caixa(e, 55, [.25, .18, .32]); caixa(mob, 95, [.17, .13, .25]); caixa(mob2, 60, [.3, .2, .3]); caixa(eu, 80, [.2, .4, .3]); caixa(amigo, 80, [.35, .35, .2]);
	const t0 = performance.now();
	Damage.render(gl, mv, proj, { use: false, exist: false, near: 0, far: 1, color: [1, 1, 1] }, T.tick);
	T.ms.push(performance.now() - t0); if (T.ms.length > 300) T.ms.shift();
	const e = gl.getError(); if (e) T.erros.push(e);
};
let antes = 0;
const roda = t => { if (T.rodando) T.quadro(Math.min(50, t - antes || 16)); antes = t; requestAnimationFrame(roda); };
UiTheme.apply?.();
DanoWindow.prepare();
requestAnimationFrame(roda);
