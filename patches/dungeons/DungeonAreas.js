/**
 * Áreas das mecânicas no chão (#1416, #1471): enchem e explodem quando enchem por completo. Círculo, anel (r0), retângulo e fatia; e as que ficam
 * (fogueira, água, barreira). Também a marca embaixo de quem precisa ser derrubado, que anda com ele. O tamanho vem da conta do servidor
 * (`cobre`, dungeon_motor.cpp): o que está pintado é o que fere (`areaRadius`, `inArea` em DungeonEstado.js; test-dungeons.mjs confere).
 *
 *   DungeonAreas.show([{ kind, x, y, r, r0, ms: duração, left: ms que faltam, form, ang, w, hide: ms até sumir, gid: quem carrega }]);   kind = o tipo do servidor
 *   DungeonAreas.follow(() => [[x, y], ...]);   perguntado a cada quadro; null desliga
 *   DungeonAreas.track(gid => [x, y] | null);   onde está quem carrega uma área
 */
import MapHooks from 'Renderer/MapHooks.js';
import Altitude from 'Renderer/Map/Altitude.js';
import { areaRadius, holeRadius, nearArea } from './DungeonEstado.js';

const VS = `#version 300 es
precision highp float;
in vec3 aPosition;
in vec2 aLocal;
in vec4 aInfo;
in vec4 aShape;
in float aHide;
out vec2 vLocal;
flat out vec4 vInfo;
flat out vec4 vShape;
flat out float vHide;
uniform mat4 uModelViewMat;
uniform mat4 uProjectionMat;
void main(void) { gl_Position = uProjectionMat * uModelViewMat * vec4(aPosition.x, aPosition.y - 0.14, aPosition.z, 1.0); vLocal = aLocal; vInfo = aInfo; vShape = aShape; vHide = aHide; }`;
// aInfo: raio, fim (s), duração (s), tipo do servidor (2 = marca). aShape: miolo livre, forma (0 círculo, 1 retângulo, 2 fatia), ângulo (rad), meia largura (células) ou meia abertura (rad)
const FS = `#version 300 es
precision highp float;
in vec2 vLocal;
flat in vec4 vInfo;
flat in vec4 vShape;
flat in float vHide;
uniform float uTime;
out vec4 fragColor;
void main(void) {
	float k = vInfo.w, len = length(vLocal), born = vInfo.y - vInfo.z;
	if (uTime > vHide) discard;
	float rim, d;   // rim: células até a borda; d: 0 no começo do enchimento, 1 na borda
	if (vShape.y > 0.5 && vShape.y < 1.5) {
		if (uTime < born) discard;
		float c = cos(vShape.z), s = sin(vShape.z), u = abs(vLocal.x * c + vLocal.y * s), v = abs(vLocal.y * c - vLocal.x * s);
		float hu = vInfo.x + 0.5, hv = vShape.w + 0.5;
		if (u > hu || v > hv) discard;
		rim = min(hu - u, hv - v);
		d = hu > hv + 0.1 ? v / hv : hv > hu + 0.1 ? u / hu : max(u / hu, v / hv);
	} else {
		if (len > vInfo.x || len < vShape.x) discard;
		rim = vInfo.x - len;
		if (vShape.x > 0.0) rim = min(rim, len - vShape.x);
		d = (len - vShape.x) / (vInfo.x - vShape.x);
		if (vShape.y > 1.5) {
			if (uTime < born) discard;
			float a = abs(mod(atan(vLocal.y, vLocal.x) - vShape.z + 9.42477796, 6.28318531) - 3.14159265);
			float out0 = (a - vShape.w) * len;   // um quarto de célula para fora: a célula cortada bem no meio pela borda também fere
			if (out0 > 0.25) discard;
			rim = min(rim, len * sin(min(vShape.w - a, 1.5707)) + 0.25);
		}
	}
	float edge = 1.0 - smoothstep(0.0, 0.32, rim), fill = clamp(1.0 - (vInfo.y - uTime) / vInfo.z, 0.0, 1.0), wave = 0.5 + 0.5 * sin(uTime * 5.0);
	if (k > 1.5 && k < 2.5) {          // marca de quem derrubar
		float ring = smoothstep(0.60, 0.72, d) * (1.0 - smoothstep(0.90, 1.0, d));
		fragColor = vec4(1.0, 0.82, 0.25, ring * (0.55 + 0.45 * (0.5 + 0.5 * sin(uTime * 6.0))));
	} else if (k > 0.5 && k < 1.5) {   // casa segura
		fragColor = vec4(0.55, 0.95, 1.0, max(0.26 + 0.08 * sin(uTime * 5.0), edge * 0.95));
	} else if (k > 2.5 && k < 3.5) {   // fogueira
		float glow = (1.0 - d) * 0.45 + 0.18 + 0.06 * sin(uTime * 9.0 + len * 3.0);
		fragColor = vec4(1.0, 0.62 - 0.2 * d, 0.16, max(glow, edge * 0.95));
	} else if (k > 3.5 && k < 4.5) {   // meteoro dividido: anéis que correm para dentro
		float ring = smoothstep(0.55, 0.95, fract(d * 3.0 + uTime * 1.4));
		fragColor = vec4(1.0, 0.86, 0.30, max(max(0.20, ring * 0.55), edge * 0.95));
	} else if (k > 4.5 && k < 5.5) {   // bomba que alguém carrega
		float inside = 1.0 - smoothstep(fill - 0.03, fill + 0.01, d);
		fragColor = vec4(0.95, 0.25, 0.90, max(max(0.14 + 0.10 * wave, inside * 0.45), edge * 0.95));
	} else if (k > 5.5 && k < 6.5) {   // as doze horas
		fragColor = vec4(0.95, 0.90, 0.75, max(0.10, edge * 0.75));
	} else if (k > 6.5 && k < 7.5) {   // lado do Sol
		fragColor = vec4(1.0, 0.78, 0.18, max(0.24 + 0.14 * fill, edge * 0.9));
	} else if (k > 7.5 && k < 8.5) {   // lado da Lua
		fragColor = vec4(0.40, 0.45, 1.0, max(0.26 + 0.14 * fill, edge * 0.9));
	} else if (k > 8.5 && k < 9.5) {   // água
		fragColor = vec4(0.12, 0.42, 0.85, 0.52 + 0.12 * sin(len * 1.6 - uTime * 4.0) + 0.10 * sin((vLocal.x + vLocal.y) * 0.9 + uTime * 2.5));
	} else if (k > 9.5 && k < 10.5) {  // barreira
		float net = max(smoothstep(0.86, 1.0, abs(sin(vLocal.x * 1.57 + uTime))), smoothstep(0.86, 1.0, abs(sin(vLocal.y * 1.57 - uTime))));
		fragColor = vec4(0.85, 0.30, 1.0, max(max(0.16, net * 0.5), edge * 0.95));
	} else if (k > 10.5) {             // redemoinho
		float arm = smoothstep(0.35, 0.95, 0.5 + 0.5 * sin(atan(vLocal.y, vLocal.x) * 3.0 + len * 1.7 + uTime * 6.0));
		fragColor = vec4(mix(0.10, 0.9, fill * 0.6), 0.45 - 0.25 * fill, 0.95 - 0.5 * fill, max(0.24 + arm * 0.42, edge * 0.95));
	} else {                           // vai explodir
		float inside = 1.0 - smoothstep(fill - 0.03, fill + 0.01, d);
		fragColor = vec4(1.0, mix(0.30, 0.12, fill), 0.08, max(max(0.20, inside * 0.55), edge * 0.95));
	}
}`;
const SIZE = 14, RAD = Math.PI / 180, t0 = performance.now(), clock = () => (performance.now() - t0) / 1000;
let areas = [], marks = [], ask = null, where = null, program = null, buffer = null, count = 0, dirty = true, installed = false;

function mesh(list) {
	const out = [];
	for (const a of list) {
		const cx = a.x + .5, cy = a.y + .5, n = Math.ceil(a.form === 1 ? Math.hypot(a.R, a.w) + 1 : a.R), form = a.form || 0;
		const x0 = Math.max(0, Math.floor(a.x - n)), x1 = Math.min(Altitude.width - 1, Math.ceil(a.x + n)), y0 = Math.max(0, Math.floor(a.y - n)), y1 = Math.min(Altitude.height - 1, Math.ceil(a.y + n));
		const ang = (a.ang || 0) * RAD, w = form === 2 ? a.w * RAD : a.w || 0, hide = a.hide || 1e9;
		for (let y = y0; y <= y1; ++y) for (let x = x0; x <= x1; ++x) {
			if ((form && !nearArea(a, x - a.x, y - a.y)) || !(Altitude.getCellType(x, y) & Altitude.TYPE.WALKABLE)) continue;
			const z = Altitude.getCell(x, y), p = [[x, z[0], y], [x + 1, z[1], y], [x, z[2], y + 1], [x + 1, z[3], y + 1]];
			for (const i of [0, 1, 2, 2, 1, 3]) out.push(p[i][0], p[i][1], p[i][2], p[i][0] - cx, p[i][2] - cy, a.R, a.end, a.dur, a.kind, a.R0, form, ang, w, hide);
		}
	}
	return new Float32Array(out);
}
const hook = {
	name: 'áreas das dungeons',
	init() { dirty = true; },
	render(stage, ctx) {
		if (stage !== 'ground' || (!areas.length && !ask)) return;
		const { gl } = ctx, now = clock(), at0 = ask?.() || [];
		if (at0.length !== marks.length || at0.some(([x, y], i) => marks[i].x !== x || marks[i].y !== y)) { marks = at0.map(([x, y]) => ({ kind: 2, x, y, R: 3, R0: 0, dur: 1, end: 1e9 })); dirty = true; }
		if (areas.some(a => a.end < now)) { areas = areas.filter(a => a.end >= now); dirty = true; }
		for (const a of areas) if (a.gid) { const p = where?.(a.gid); if (p && (p[0] !== a.x || p[1] !== a.y)) { [a.x, a.y] = p; dirty = true; } }
		if (!program) { program = ctx.createProgram(VS, FS); buffer = gl.createBuffer(); dirty = true; }
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		if (dirty) {
			const data = mesh([...areas, ...marks]);
			gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
			count = data.length / SIZE;
			dirty = false;
		}
		if (!count) return;
		const at = program.attribute, blend = gl.isEnabled(gl.BLEND), mask = gl.getParameter(gl.DEPTH_WRITEMASK);
		gl.useProgram(program);
		gl.uniformMatrix4fv(program.uniform.uModelViewMat, false, ctx.modelView);
		gl.uniformMatrix4fv(program.uniform.uProjectionMat, false, ctx.projection);
		gl.uniform1f(program.uniform.uTime, now);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
		gl.depthMask(false);
		const parts = [[at.aPosition, 3, 0], [at.aLocal, 2, 12], [at.aInfo, 4, 20], [at.aShape, 4, 36], [at.aHide, 1, 52]];
		for (const [i, n, off] of parts) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, SIZE * 4, off); }
		gl.drawArrays(gl.TRIANGLES, 0, count);
		for (const [i] of parts) gl.disableVertexAttribArray(i);
		gl.depthMask(mask);
		if (!blend) gl.disable(gl.BLEND);
	},
	free(gl) {
		if (buffer) gl.deleteBuffer(buffer);
		if (program) gl.deleteProgram(program);
		program = buffer = null;
		dirty = true;
	},
};
function install() { if (!installed) { installed = true; MapHooks.register(hook); } }
export function show(list) {
	const now = clock();
	areas = list.map(a => ({ kind: a.kind, x: a.x, y: a.y, R: a.form === 1 ? a.r : areaRadius(a.r), R0: a.r0 >= 0 ? holeRadius(a.r0) : 0, dur: Math.max(.1, a.ms / 1000), end: now + a.left / 1000,
		form: a.form || 0, ang: a.ang || 0, w: a.w || 0, hide: a.hide > 0 ? now + (a.left - a.ms + a.hide) / 1000 : 0, gid: a.gid || 0 }));
	dirty = true;
	if (areas.length) install();
}
export function follow(fn) {
	ask = fn || null;
	if (ask) install(); else if (marks.length) { marks = []; dirty = true; }
}
export const track = fn => { where = fn; };
export default { show, follow, track };
