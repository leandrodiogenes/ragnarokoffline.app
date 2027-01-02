/**
 * UI/Components/MapaMonstros/AreasNoChao.js — quadrados coloridos no chão do mapa e no minimapa, com rótulo, e escolher um ponto clicando no
 * chão (#1055). Não sabe nada de monstros: serve para qualquer janela que marque um lugar do mapa.
 *
 *   import AreasNoChao from 'UI/Components/MapaMonstros/AreasNoChao.js';
 *   AreasNoChao.show([{ x, y, rx, ry, color: '#ffd35c', label: 'Poring × 30', strong: true }]);   // células; raio 0 = uma célula só
 *   AreasNoChao.show([]);                       // apaga
 *   AreasNoChao.pick({ rx, ry, color, label, done: (x, y) => {} });   // o próximo clique (ou toque) no chão escolhe; não anda nem ataca
 *   AreasNoChao.cancel();                       // desiste de escolher; AreasNoChao.picking() diz se está escolhendo
 *
 * - Chão: gancho do MapHooks na fase 'models', depois dos modelos (o piso de alguns mapas é feito deles e cobria a área, #1688) e antes dos personagens. Árvore e parede continuam na frente.
 * - Só a célula onde dá para andar é pintada; o contorno mostra o quadrado inteiro. A malha é refeita só quando algo muda.
 * - Minimapa: `globalThis.__minimapOver` (ligado no MiniMapCommon por scripts/mochila/mapa_monstros.py).
 * - Rótulo: elemento por cima do jogo e por baixo das janelas, parado no centro da área.
 */
import MapHooks from 'Renderer/MapHooks.js';
import Renderer from 'Renderer/Renderer.js';
import Altitude from 'Renderer/Map/Altitude.js';
import Mouse from 'Controls/MouseEventHandler.js';

// A profundidade vale como se a marca estivesse meia célula mais perto da câmera: o piso de modelo 3D tem saliências acima da altura de andar. Na tela ela não sai do lugar.
const VS = `#version 300 es
precision highp float;
in vec3 aPosition;
in vec4 aColor;
out vec4 vColor;
uniform mat4 uModelViewMat;
uniform mat4 uProjectionMat;
void main(void) {
	vec4 eye = uModelViewMat * vec4(aPosition.x, aPosition.y - 0.12, aPosition.z, 1.0), near = uProjectionMat * vec4(eye.xyz * (1.0 - min(0.5, 0.5 / max(length(eye.xyz), 0.001))), 1.0);
	gl_Position = uProjectionMat * eye;
	gl_Position.z = near.z / near.w * gl_Position.w;
	vColor = aColor;
}`;
const FS = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 fragColor;
void main(void) { fragColor = vColor; }`;
const LINE = 0.18;   // largura do contorno, em células

let areas = [], picking = null, hover = null;
let program = null, buffer = null, count = 0, dirty = true, installed = false;
let box = null;      // rótulos
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

function mesh() {
	const out = [];
	const quad = (x0, y0, x1, y1, h, c, a) => {   // h(x, y) = altura do canto
		const p = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [x, h(x, y), y]);
		for (const i of [0, 1, 2, 2, 1, 3]) out.push(...p[i], ...c, a);
	};
	const list = hover ? [...areas, hover] : areas;
	for (const s of list) {
		const c = rgb(s.color), x0 = Math.max(0, s.x - s.rx), y0 = Math.max(0, s.y - s.ry), x1 = Math.min(Altitude.width - 1, s.x + s.rx), y1 = Math.min(Altitude.height - 1, s.y + s.ry);
		for (let y = y0; y <= y1; ++y) {
			for (let x = x0; x <= x1; ++x) {
				const z = Altitude.getCell(x, y), [a, b, d, e] = z;   // cantos: (x,y) (x+1,y) (x,y+1) (x+1,y+1)
				const h = (px, py) => { const u = px - x, v = py - y; return (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + e * u) * v; };
				if (Altitude.getCellType(x, y) & Altitude.TYPE.WALKABLE) quad(x, y, x + 1, y + 1, h, c, s.strong ? 0.26 : 0.12);
				if (y === s.y - s.ry) quad(x, y, x + 1, y + LINE, h, c, 0.95);
				if (y === s.y + s.ry) quad(x, y + 1 - LINE, x + 1, y + 1, h, c, 0.95);
				if (x === s.x - s.rx) quad(x, y, x + LINE, y + 1, h, c, 0.95);
				if (x === s.x + s.rx) quad(x + 1 - LINE, y, x + 1, y + 1, h, c, 0.95);
			}
		}
	}
	return new Float32Array(out);
}

function labels(modelView, projection) {
	const list = (hover ? [...areas, hover] : areas).filter(s => s.label), w = window.innerWidth, h = window.innerHeight, used = new Map();
	if (!box) {
		box = document.createElement('div');
		box.className = 'areas-no-chao';
		box.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:2;font:600 13px "Segoe UI",system-ui,sans-serif';
		document.body.append(box);
	}
	while (box.children.length < list.length) {
		const e = document.createElement('span');
		e.style.cssText = 'position:absolute;left:0;top:0;padding:2px 8px;border-radius:min(5px, var(--ui-r-max, 99px));background:rgba(8,12,20,.85);white-space:nowrap;will-change:transform';   /* tema:sobre-o-jogo */
		box.append(e);
	}
	[...box.children].forEach((e, i) => {
		const s = list[i];
		let show = false;
		if (s) {
			const c = Altitude.getCell(s.x, s.y), X = s.x + 0.5, Y = (c[0] + c[1] + c[2] + c[3]) / 4, Z = s.y + 0.5, m = modelView, p = projection;
			const v = [0, 1, 2, 3].map(r => m[r] * X + m[r + 4] * Y + m[r + 8] * Z + m[r + 12]), cw = p[3] * v[0] + p[7] * v[1] + p[11] * v[2] + p[15] * v[3];
			const cx = (p[0] * v[0] + p[4] * v[1] + p[8] * v[2] + p[12] * v[3]) / cw, cy = (p[1] * v[0] + p[5] * v[1] + p[9] * v[2] + p[13] * v[3]) / cw;
			show = cw > 0 && Math.abs(cx) < 1.1 && Math.abs(cy) < 1.1;
			if (show) {
				const k = `${s.x},${s.y}`, n = used.get(k) || 0;   // no mesmo centro: um embaixo do outro
				used.set(k, n + 1);
				if (e.textContent !== s.label) e.textContent = s.label;
				e.style.color = s.color;
				e.style.transform = `translate(${Math.round((cx + 1) / 2 * w)}px,${Math.round((1 - cy) / 2 * h) + n * 26}px) translate(-50%,-50%)`;
			}
		}
		const vis = show ? 'visible' : 'hidden';
		if (e.style.visibility !== vis) e.style.visibility = vis;
	});
}

const hook = {
	name: 'áreas no chão',
	init() { dirty = true; },
	render(stage, ctx) {
		if (stage !== 'models') return;   // o jogo zera Mouse.world no começo do quadro e só o acha depois do chão
		if (picking && Mouse.intersect && Mouse.world.x >= 0) {
			const { x, y } = Mouse.world;
			if (!hover || hover.x !== x || hover.y !== y) { hover = { ...picking, x, y, strong: true }; dirty = true; }
		}
		if (!areas.length && !picking) return;
		const { gl } = ctx;
		if (!program) { program = ctx.createProgram(VS, FS); buffer = gl.createBuffer(); dirty = true; }
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		if (dirty) {
			const data = mesh();
			gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
			count = data.length / 7;
			dirty = false;
		}
		if (count) {
			const { aPosition, aColor } = program.attribute, blend = gl.isEnabled(gl.BLEND), mask = gl.getParameter(gl.DEPTH_WRITEMASK);
			gl.useProgram(program);
			gl.uniformMatrix4fv(program.uniform.uModelViewMat, false, ctx.modelView);
			gl.uniformMatrix4fv(program.uniform.uProjectionMat, false, ctx.projection);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
			gl.depthMask(false);
			gl.enableVertexAttribArray(aPosition);
			gl.enableVertexAttribArray(aColor);
			gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 28, 0);
			gl.vertexAttribPointer(aColor, 4, gl.FLOAT, false, 28, 12);
			gl.drawArrays(gl.TRIANGLES, 0, count);
			gl.disableVertexAttribArray(aPosition);
			gl.disableVertexAttribArray(aColor);
			gl.depthMask(mask);
			if (!blend) gl.disable(gl.BLEND);
		}
		labels(ctx.modelView, ctx.projection);
	},
	free(gl) {
		if (buffer) gl.deleteBuffer(buffer);
		if (program) gl.deleteProgram(program);
		program = buffer = null;
		dirty = true;
		clearLabels();
	},
};
function clearLabels() { box?.replaceChildren(); }

/** Quadrados no minimapa: chamado pelo MiniMapCommon logo depois do desenho do mapa. */
function mini(ctx, px, py) {
	for (const s of areas) {
		const x = px(s.x - s.rx), y = py(s.y + s.ry), w = Math.max(3, px(s.x + s.rx + 1) - x), h = Math.max(3, py(s.y - s.ry - 1) - y);
		ctx.strokeStyle = s.color;
		ctx.lineWidth = s.strong ? 2 : 1;
		ctx.strokeRect(x + 0.5, y + 0.5, w, h);
	}
}

// ---------------------------------------------------------------- escolher um ponto
const onGame = e => e.target === Renderer.canvas || e.target === document.body || e.target === document.documentElement;
function stop(e) { e.preventDefault(); e.stopImmediatePropagation(); }
function press(e) {
	if (!picking || !onGame(e) || (e.type === 'mousedown' && e.button !== 0)) return;
	stop(e);
	const t = e.touches?.[0];
	if (t) { Mouse.screen.x = t.clientX; Mouse.screen.y = t.clientY; }
	const choose = () => {
		if (!picking || !hover || hover.x < 0 || hover.y < 0) return;
		const { done } = picking, { x, y } = hover;
		cancel();
		done(x, y);
	};
	if (!t) { choose(); return; }
	// no toque o ponto do chão só é conhecido depois de desenhar com o dedo no lugar novo
	hover = null;
	let frames = 0;
	const wait = () => { if (hover || ++frames > 10) choose(); else requestAnimationFrame(wait); };
	requestAnimationFrame(wait);
}
const LISTEN = ['mousedown', 'touchstart'];
export function cancel() {
	if (!picking) return;
	picking = hover = null;
	dirty = true;
	LISTEN.forEach(n => window.removeEventListener(n, press, true));
	if (!areas.length) clearLabels();
}
export function pick(spec) {
	cancel();
	picking = spec;
	dirty = true;
	install();
	LISTEN.forEach(n => window.addEventListener(n, press, { capture: true, passive: false }));
}
export const picking_ = () => !!picking;

function install() {
	if (installed) return;
	installed = true;
	MapHooks.register(hook);
	globalThis.__minimapOver = mini;
}
// quem marca o chão entra aqui: com alguma marca na tela, a grama do Ambiente deita para não escondê-la (#1907)
(globalThis.__marcasNoChao ||= new Set()).add(() => areas.length > 0 || Boolean(hover));
export function show(list) {
	areas = list;
	dirty = true;
	if (list.length) install();
	else if (!picking) clearLabels();
}
export default { show, pick, cancel, picking: picking_ };
