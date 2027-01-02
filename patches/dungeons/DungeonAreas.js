/**
 * Áreas das mecânicas no chão (#1416, #1471, #1648): enchem e explodem quando enchem por completo. Círculo, anel (r0), retângulo e fatia; e as que ficam
 * (fogueira, água, barreira, luz, vazio, ponto, forja, para-raios, terreno): a malha delas é guardada, porque a sala inteira pode ser refeita a cada passo da lanterna. Também a marca embaixo de quem precisa ser derrubado, que anda com ele. O tamanho vem da conta do servidor
 * (`cobre`, dungeon_motor.cpp): o que está pintado é o que fere (`areaRadius`, `inArea` em DungeonEstado.js; test-dungeons.mjs confere).
 *
 *   DungeonAreas.show([{ kind, x, y, r, r0, ms: duração, left: ms que faltam, form, ang, w, hide: ms até sumir, gid: quem carrega }]);   kind = o tipo do servidor
 *   DungeonAreas.follow(() => [[x, y], ...]);   perguntado a cada quadro; null desliga
 *   DungeonAreas.track(gid => [x, y] | null);   onde está quem carrega uma área
 */
import MapHooks from 'Renderer/MapHooks.js';
import Altitude from 'Renderer/Map/Altitude.js';
import { areaRadius, holeRadius, nearArea } from './DungeonEstado.js';

// A profundidade vale como se a marca estivesse meia célula mais perto da câmera: o piso de modelo 3D tem saliências acima da altura de andar. Na tela ela não sai do lugar.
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
void main(void) {
	vec4 eye = uModelViewMat * vec4(aPosition.x, aPosition.y - 0.14, aPosition.z, 1.0), near = uProjectionMat * vec4(eye.xyz * (1.0 - min(0.5, 0.5 / max(length(eye.xyz), 0.001))), 1.0);
	gl_Position = uProjectionMat * eye;
	gl_Position.z = near.z / near.w * gl_Position.w;
	vLocal = aLocal; vInfo = aInfo; vShape = aShape; vHide = aHide;
}`;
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
	if (uTime < born && ((k > 0.5 && k < 1.5) || (k > 19.5 && k < 20.5))) discard;   // casa segura e placa em sequência: cada uma na sua vez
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
	} else if (k > 26.5) {             // The Lovers: fique dentro; são dois, um em volta de cada ligado, e por isso quase só a borda
		float dash = step(0.35, fract((atan(vLocal.y, vLocal.x) / 6.28318531 + uTime * 0.05) * 14.0));
		fragColor = vec4(0.45, 1.0, 0.72, max(0.07 + 0.03 * wave, edge * (0.35 + 0.6 * dash)));
	} else if (k > 25.5) {             // linha do portão: alguém precisa ficar nela
		float ring = smoothstep(0.55, 0.95, fract(vLocal.x * 0.35 + vLocal.y * 0.35 - uTime * 0.9));
		fragColor = vec4(0.35, 0.65, 1.0, max(max(0.22, ring * 0.45), edge * 0.95));
	} else if (k > 24.5) {             // só vale golpe de dentro
		fragColor = vec4(0.35, 0.75, 1.0, max(0.10 + 0.05 * wave, edge * 0.9));
	} else if (k > 20.5) {             // terreno: água, terra, fogo, vento
		vec3 c = k < 21.5 ? vec3(0.20, 0.55, 1.0) : k < 22.5 ? vec3(0.72, 0.52, 0.22) : k < 23.5 ? vec3(1.0, 0.40, 0.12) : vec3(0.45, 0.95, 0.45);
		float ripple = 0.5 + 0.5 * sin(len * 2.2 - uTime * 3.0);
		fragColor = vec4(c, max(0.24 + 0.14 * ripple, edge * 0.95));
	} else if (k > 19.5) {             // placa que acende na ordem
		fragColor = vec4(1.0, 0.93, 0.45, max(0.62, edge));
	} else if (k > 18.5) {             // placa apagada
		fragColor = vec4(0.80, 0.80, 0.90, max(0.10, edge * 0.70));
	} else if (k > 17.5) {             // raio que alguém carrega
		float inside = 1.0 - smoothstep(fill - 0.03, fill + 0.01, d), spark = smoothstep(0.80, 1.0, abs(sin(atan(vLocal.y, vLocal.x) * 5.0 + uTime * 11.0)));
		fragColor = vec4(1.0, 0.95, 0.30, max(max(0.14 + 0.35 * spark, inside * 0.45), edge * 0.95));
	} else if (k > 16.5) {             // para-raios; w = 1: já carregado
		fragColor = vShape.w > 0.5 ? vec4(1.0, 0.92, 0.35, max(0.40, edge * 0.95)) : vec4(0.35, 0.95, 0.95, max(0.16 + 0.10 * wave, edge * 0.95));
	} else if (k > 15.5) {             // forja: entregar aqui
		float ring = smoothstep(0.60, 1.0, fract(d * 2.0 + uTime * 0.9));
		fragColor = vec4(1.0, 0.60, 0.15, max(max(0.22, ring * 0.50), edge * 0.95));
	} else if (k > 14.5) {             // minério ou alma no chão
		fragColor = vec4(0.80, 0.55, 1.0, max((1.0 - d) * 0.85 + 0.10 * wave, edge * 0.95));
	} else if (k > 13.5) {             // ponto a dominar; w = quanto já encheu, de 0 a 1000
		float done = vShape.w / 1000.0, a = (atan(vLocal.x, vLocal.y) + 3.14159265) / 6.28318531;
		fragColor = done > 0.999 ? vec4(0.35, 0.95, 0.45, max(0.30, edge * 0.95)) : a < done ? vec4(0.35, 0.95, 0.45, max(0.42, edge * 0.95)) : vec4(1.0, 0.85, 0.35, max(0.14 + 0.06 * wave, edge * 0.95));
	} else if (k > 12.5) {             // o chão que caiu
		float swirl = 0.5 + 0.5 * sin(vLocal.x * 0.7 + sin(vLocal.y * 0.5 + uTime) * 2.0 + uTime * 0.6);
		fragColor = vec4(0.10 + 0.12 * swirl, 0.02, 0.22 + 0.16 * swirl, max(0.72, edge * 0.95));
		if (edge > 0.05) fragColor.rgb = mix(fragColor.rgb, vec3(0.75, 0.30, 1.0), edge);
	} else if (k > 11.5) {             // luz da lanterna
		fragColor = vec4(1.0, 0.88, 0.52, max((1.0 - d) * 0.34 + 0.10, edge * (0.65 + 0.25 * wave)));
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

/** Malhas das que ficam no chão: refazer o vazio inteiro a cada aviso custava caro (milhares de células). */
const kept = new Map();
function mesh(list) {
	const parts = [], live = new Set();
	for (const a of list) {
		const key = a.fixa ? `${a.kind},${a.x},${a.y},${a.R},${a.R0},${a.form},${a.ang},${a.w},${Altitude.width}` : '';
		let part = key && kept.get(key);
		if (!part) part = new Float32Array(cells(a));
		if (key) { kept.set(key, part); live.add(key); }
		parts.push(part);
	}
	for (const key of kept.keys()) if (!live.has(key)) kept.delete(key);
	const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
	let at = 0;
	for (const p of parts) { all.set(p, at); at += p.length; }
	return all;
}
function cells(a) {
	const out = [];
	{
		const cx = a.x + .5, cy = a.y + .5, n = Math.ceil(a.form === 1 ? Math.hypot(a.R, a.w) + 1 : a.R), form = a.form || 0;
		const x0 = Math.max(0, Math.floor(a.x - n)), x1 = Math.min(Altitude.width - 1, Math.ceil(a.x + n)), y0 = Math.max(0, Math.floor(a.y - n)), y1 = Math.min(Altitude.height - 1, Math.ceil(a.y + n));
		const ang = (a.ang || 0) * RAD, w = form === 2 ? a.w * RAD : a.w || 0, hide = a.hide || 1e9;
		for (let y = y0; y <= y1; ++y) for (let x = x0; x <= x1; ++x) {
			if ((form && !nearArea(a, x - a.x, y - a.y)) || !(Altitude.getCellType(x, y) & Altitude.TYPE.WALKABLE)) continue;
			const z = Altitude.getCell(x, y), p = [[x, z[0], y], [x + 1, z[1], y], [x, z[2], y + 1], [x + 1, z[3], y + 1]];
			for (const i of [0, 1, 2, 2, 1, 3]) out.push(p[i][0], p[i][1], p[i][2], p[i][0] - cx, p[i][2] - cy, a.R, a.end, a.dur, a.kind, a.R0, form, ang, w, hide);
		}
	}
	return out;
}
const hook = {
	name: 'áreas das dungeons',
	init() { dirty = true; },
	render(stage, ctx) {
		if (stage !== 'models' || (!areas.length && !ask)) return;   // depois dos modelos: em mapa com o piso feito de modelos (dg_nine, dg_ferry) ele cobria a marca (#1688)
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
// quem marca o chão entra aqui: com alguma marca na tela, a grama do Ambiente deita para não escondê-la (#1907)
(globalThis.__marcasNoChao ||= new Set()).add(() => areas.length > 0 || marks.length > 0);
function install() { if (!installed) { installed = true; MapHooks.register(hook); } }
export function show(list) {
	const now = clock();
	areas = list.map(a => ({ kind: a.kind, x: a.x, y: a.y, R: a.form === 1 ? a.r : areaRadius(a.r), R0: a.r0 >= 0 ? holeRadius(a.r0) : 0, fixa: a.ms >= 3600000, dur: a.ms >= 3600000 ? 1 : Math.max(.1, a.ms / 1000), end: a.ms >= 3600000 ? 1e9 : now + a.left / 1000,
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
