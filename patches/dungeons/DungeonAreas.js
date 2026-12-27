/**
 * Áreas das mecânicas no chão (#1416): o círculo enche do centro para a borda e explode quando encosta nela. O anel (r0) enche do miolo para fora,
 * e o miolo fica livre. Também o círculo claro (seguro) e a marca embaixo de quem precisa ser derrubado, que anda com ele. O tamanho vem da conta do servidor (`cobre`, dungeon_motor.cpp): o que está pintado é o que fere (`areaRadius`).
 *
 *   DungeonAreas.show([{ kind: 0 perigo | 1 seguro, x, y, r, r0: raio do miolo livre (-1 ou nada = cheio), ms: duração, left: ms que faltam }]);
 *   DungeonAreas.follow(() => [[x, y], ...]);   perguntado a cada quadro; null desliga
 */
import MapHooks from 'Renderer/MapHooks.js';
import Altitude from 'Renderer/Map/Altitude.js';
import { areaRadius, holeRadius } from './DungeonEstado.js';

const VS = `#version 300 es
precision highp float;
in vec3 aPosition;
in vec2 aLocal;
in vec4 aInfo;
in float aInner;
out vec2 vLocal;
flat out vec4 vInfo;
flat out float vInner;
uniform mat4 uModelViewMat;
uniform mat4 uProjectionMat;
void main(void) { gl_Position = uProjectionMat * uModelViewMat * vec4(aPosition.x, aPosition.y - 0.14, aPosition.z, 1.0); vLocal = aLocal; vInfo = aInfo; vInner = aInner; }`;
// aInfo: raio, fim (s), duração (s), tipo (0 perigo, 1 seguro, 2 marca)
const FS = `#version 300 es
precision highp float;
in vec2 vLocal;
flat in vec4 vInfo;
flat in float vInner;
uniform float uTime;
out vec4 fragColor;
void main(void) {
	float d = length(vLocal) / vInfo.x, in0 = vInner / vInfo.x;
	if (d > 1.0 || d < in0) discard;
	float line = 0.32 / vInfo.x, edge = smoothstep(1.0 - line, 1.0, d);
	if (vInner > 0.0) edge = max(edge, 1.0 - smoothstep(in0, in0 + line, d));
	if (vInfo.w > 1.5) {
		float p = 0.5 + 0.5 * sin(uTime * 6.0);
		float ring = smoothstep(0.60, 0.72, d) * (1.0 - smoothstep(0.90, 1.0, d));
		fragColor = vec4(1.0, 0.82, 0.25, ring * (0.55 + 0.45 * p));
	} else if (vInfo.w > 0.5) {
		fragColor = vec4(0.55, 0.95, 1.0, max(0.26 + 0.08 * sin(uTime * 5.0), edge * 0.95));
	} else {
		float fill = clamp(1.0 - (vInfo.y - uTime) / vInfo.z, 0.0, 1.0);
		float inside = 1.0 - smoothstep(fill - 0.03, fill + 0.01, (d - in0) / (1.0 - in0));
		fragColor = vec4(1.0, mix(0.30, 0.12, fill), 0.08, max(max(0.20, inside * 0.55), edge * 0.95));
	}
}`;
const SIZE = 10, t0 = performance.now(), clock = () => (performance.now() - t0) / 1000;
let areas = [], marks = [], ask = null, program = null, buffer = null, count = 0, dirty = true, installed = false;

function mesh(list) {
	const out = [];
	for (const a of list) {
		const cx = a.x + .5, cy = a.y + .5, n = Math.ceil(a.R);
		for (let y = Math.max(0, a.y - n); y <= Math.min(Altitude.height - 1, a.y + n); ++y) for (let x = Math.max(0, a.x - n); x <= Math.min(Altitude.width - 1, a.x + n); ++x) {
			if (!(Altitude.getCellType(x, y) & Altitude.TYPE.WALKABLE)) continue;
			const z = Altitude.getCell(x, y), p = [[x, z[0], y], [x + 1, z[1], y], [x, z[2], y + 1], [x + 1, z[3], y + 1]];
			for (const i of [0, 1, 2, 2, 1, 3]) out.push(...p[i], p[i][0] - cx, p[i][2] - cy, a.R, a.end, a.dur, a.kind, a.R0);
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
		const parts = [[at.aPosition, 3, 0], [at.aLocal, 2, 12], [at.aInfo, 4, 20], [at.aInner, 1, 36]];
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
	areas = list.map(a => ({ kind: a.kind, x: a.x, y: a.y, R: areaRadius(a.r), R0: a.r0 >= 0 ? holeRadius(a.r0) : 0, dur: Math.max(.1, a.ms / 1000), end: now + a.left / 1000 }));
	dirty = true;
	if (areas.length) install();
}
export function follow(fn) {
	ask = fn || null;
	if (ask) install(); else if (marks.length) { marks = []; dirty = true; }
}
export default { show, follow };
