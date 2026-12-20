/**
 * Renderer/Effects/Ceu/CeuCamada.js — nuvens por cima do personagem, entre ele e a câmera (épico 63, #959).
 *
 * Desenhada logo depois do Sky.render (scripts/mochila/ceu.py põe a chamada no MapRenderer), SEM teste de profundidade:
 * fica por cima do mapa e de todo mundo. As texturas são as nuvens do client (effect/cloud1-4.tga).
 * - posição no mundo: fixa, numa grade de quadros de 16 células (cada quadro sorteia as suas nuvens sempre igual), na altura
 *   escolhida acima do personagem; o vento move todas. Desenha os quadros que cobrem a área que a tela enxerga naquela altura,
 *   com folga: como a câmera é inclinada, essa área fica ao SUL do personagem (uns 0,8 × a altura). Assim nenhuma nuvem nasce
 *   ou some dentro da tela quando ele anda (antes era um quadrado em volta dele e só o alto da tela tinha nuvem);
 * - o "buraco": a nuvem some perto do personagem NA TELA (as duas posições projetadas), então ele nunca fica coberto;
 * - a câmera: a altura dela vem da própria matriz (o olho), e a nuvem some quando a câmera chega perto da camada.
 * Para cima é o z POSITIVO no roBrowser (as nuvens antigas do Sky, em z = -10, ficam embaixo do mapa) e, no espaço do GL
 * (o SpriteRenderer.vs usa y = -z), o olho da câmera fica no y menor que o do personagem.
 * globalThis.__ceuDiag() mostra o último quadro (só leitura).
 * Ajustes: CeuDados (up, off:<mapa>), do servidor.
 */
import SpriteRenderer from 'Renderer/SpriteRenderer.js';
import Client from 'Core/Client.js';
import WebGL from 'Utils/WebGL.js';
import Session from 'Engine/SessionStorage.js';
import DB from 'DB/DBManager.js';
import { mat4, vec4 } from 'Utils/gl-matrix.js';
import CeuDados from './CeuDados.js';
import CeuMapa from './CeuMapa.js';

const TILE = 16; // as nuvens moram numa grade fixa no mundo, em quadros de 16 células (com o vento por cima)
const AREA = 70 * 70; // "Quantidade" = nuvens numa área de 70×70 células
const MAX_DRAW = 600; // nuvens na tela por quadro: acima disso a camada afina por igual (nunca corta um lado da tela)
const MAX_REACH = 140; // até onde (células) a camada vai do ponto que a câmera olha
const CLIENT_TO_CELL = 0.2; // a altura do client (Height do mapskydata, GAT) em células: o roBrowser lê o GAT × 0,2
const SPRITE_TO_CELL = 1 / 35; // SpriteRenderer: size / 175 × 5

/** Número 0-1 fixo para (quadro i, j, nuvem k, campo f): a mesma nuvem sempre no mesmo lugar */
function rnd(i, j, k, f) {
	let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(k + 1, 0x27d4eb2d) ^ Math.imul(f + 7, 0x165667b1);
	h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
	h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const textures = [];
let loading = false;
let texGl = null;
let driftX = 0;
let driftY = 0;
let lastTick = 0;
let keep = 1; // parte das nuvens desenhada (afina quando há nuvem demais na tela, com o zoom bem afastado)
const diag = { active: false, why: '', textures: 0, camAbove: 0, tiles: 0, area: '', onScreen: 0, keep: 1, drawn: 0, offScreen: 0, thinned: 0, capped: 0, behindCamera: 0, nearCamera: 0, hole: 0, faint: 0 };
globalThis.__ceuDiag = () => ({ ...diag, up: { ...CeuDados.get().up }, loaded: CeuDados.get().loaded, gm: CeuDados.get().gm,
	map: CeuMapa.current()?.mapname || '', hasSky: CeuMapa.currentHasSky(), off: [...CeuDados.get().off] });
const mvp = mat4.create();
const inv = mat4.create();
const invMvp = mat4.create();
const clip = vec4.create();
const rayA = vec4.create();
const rayB = vec4.create();

function loadTextures(gl) {
	if (loading && texGl === gl) return;
	loading = true;
	texGl = gl;
	textures.length = 0;
	for (let i = 0; i < 4; i++) {
		Client.loadFile('data/texture/effect/cloud' + (i + 1) + '.tga', buffer => {
			WebGL.texture(gl, buffer, texture => {
				textures[i] = texture;
			});
		});
	}
}

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

/** A cor das nuvens (0-1) */
function color(up) {
	let rgb = CeuDados.UP_RGB[up.color];
	if (up.color === 'custom') rgb = CeuDados.rgbOf(up.custom);
	if (up.color === 'sky') {
		const bg = CeuMapa.currentBackground();
		rgb = bg && bg.some(v => v) ? bg.map(v => Math.min(255, v + 50)) : [255, 255, 255];
	}
	rgb = rgb || [255, 255, 255];
	return [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255];
}

/** Projeta um ponto do mundo (x, y em células, z = altura do roBrowser) para a tela; null atrás da câmera */
function toScreen(x, y, z, width, height) {
	// o mesmo que o Project do SpriteRenderer.vs faz com a posição: (x + 0,5, -z, y + 0,5)
	vec4.set(clip, x + 0.5, -z, y + 0.5, 1);
	vec4.transformMat4(clip, clip, mvp);
	if (clip[3] <= 0.0001) return null;
	return [(clip[0] / clip[3] * 0.5 + 0.5) * width, (0.5 - clip[1] / clip[3] * 0.5) * height, clip[3]];
}

/**
 * Onde o raio que sai do ponto (nx, ny) da tela (-1 a 1) bate na altura z do mundo: [x, y] em células, ou null se o raio
 * não desce até ela (aponta para cima do horizonte). Usa a matriz invertida do quadro (invMvp).
 */
function screenToPlane(nx, ny, z) {
	vec4.set(rayA, nx, ny, -1, 1);
	vec4.transformMat4(rayA, rayA, invMvp);
	vec4.set(rayB, nx, ny, 1, 1);
	vec4.transformMat4(rayB, rayB, invMvp);
	for (let i = 0; i < 3; i++) {
		rayA[i] /= rayA[3];
		rayB[i] /= rayB[3];
	}
	const dy = rayB[1] - rayA[1];
	if (Math.abs(dy) < 1e-6) return null;
	const t = (-z - rayA[1]) / dy;
	if (t <= 0) return null;
	return [rayA[0] + (rayB[0] - rayA[0]) * t - 0.5, rayA[2] + (rayB[2] - rayA[2]) * t - 0.5];
}

/**
 * Esta camada aparece neste mapa?
 * @return {boolean}
 */
export function activeHere() {
	const state = CeuDados.get();
	const map = CeuMapa.current()?.mapname;
	diag.why = !map ? 'sem mapa' : state.up.where === 'off' ? 'desligado' : DB.isIndoor(map) ? 'mapa fechado'
		: state.off.has(CeuDados.mapKey(map)) ? 'desativado neste mapa' : state.up.where === 'sky' && !CeuMapa.currentHasSky() ? 'mapa sem céu' : '';
	return !diag.why;
}

/**
 * @param {WebGLRenderingContext} gl
 * @param {mat4} modelView
 * @param {mat4} projection
 * @param {object} fog
 * @param {number} tick
 */
export function render(gl, modelView, projection, fog, tick) {
	const entity = Session.Entity;
	diag.active = !!entity && activeHere();
	if (!diag.active) {
		lastTick = tick;
		return;
	}
	if (!textures.length || texGl !== gl) loadTextures(gl);
	diag.textures = textures.filter(Boolean).length;
	if (!diag.textures) {
		lastTick = tick;
		return;
	}
	const up = CeuDados.get().up;
	const dt = Math.min(Math.max(tick - (lastTick || tick), 0), 250) / 1000;
	lastTick = tick;

	// vento: 0° = norte (+y), 90° = leste (+x); 100% = 3 células por segundo
	const speed = (up.wind / 100) * 3;
	const rad = (up.dir * Math.PI) / 180;
	driftX += Math.sin(rad) * speed * dt;
	driftY += Math.cos(rad) * speed * dt;

	mat4.multiply(mvp, projection, modelView);
	mat4.invert(invMvp, mvp);
	// altura da câmera acima do personagem, pelo olho da matriz: o personagem está no y do GL = -pz, e o olho fica no y menor
	mat4.invert(inv, modelView);
	const [px, py, pz] = entity.position;
	const camAbove = -(inv[13] + pz);
	diag.camAbove = Math.round(camAbove * 10) / 10;
	diag.onScreen = diag.drawn = diag.offScreen = diag.thinned = diag.capped = diag.behindCamera = diag.nearCamera = diag.hole = diag.faint = diag.tiles = 0;
	const width = gl.drawingBufferWidth;
	const height = gl.drawingBufferHeight;
	const me = toScreen(px, py, pz + 2, width, height); // o peito do personagem
	const scale = height / 1080; // buraco e borda em pixels de uma tela de 1080 de altura
	const holeR = up.hole * scale;
	const soft = up.soft * scale;
	const gapCells = Math.max(1, up.gap * CLIENT_TO_CELL);
	const baseH = up.height * CLIENT_TO_CELL;
	const thick = up.thick * CLIENT_TO_CELL;
	const [r, g, b] = color(up);
	const sizeCells = up.size * 5 * SPRITE_TO_CELL; // largura de uma nuvem média, em células
	// meia nuvem em pixels por unidade de distância (clip w): a nuvem que não encosta na tela nem é desenhada
	const halfPx = (sizeCells / 2) * Math.max(projection[0] * width, projection[5] * height) / 2;

	// A área que a tela enxerga nas alturas da camada (a de baixo e a de cima): a câmera é inclinada, então essa área fica
	// ao sul do personagem e cresce com a altura. As nuvens são fixas no mundo e cobrem essa área com folga: nenhuma
	// nasce nem some dentro da tela quando o personagem anda.
	const top = Math.min(baseH + thick, camAbove - 0.5);
	const center = screenToPlane(0, 0, pz + Math.min(baseH, top)) || [px, py];
	let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
	for (const h of [baseH - thick, top]) {
		for (const [nx, ny] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1], [0, -1]]) {
			let at = screenToPlane(nx, ny, pz + h);
			if (!at || Math.hypot(at[0] - center[0], at[1] - center[1]) > MAX_REACH) {
				// raio acima do horizonte ou longe demais: vai até o alcance máximo, na direção dele
				const far = screenToPlane(nx, Math.min(ny, 0), pz + h) || center;
				const dx = far[0] - center[0], dy = far[1] - center[1];
				const len = Math.hypot(dx, dy) || 1;
				at = [center[0] + (dx / len) * MAX_REACH, center[1] + (dy / len) * MAX_REACH];
			}
			minX = Math.min(minX, at[0]); maxX = Math.max(maxX, at[0]);
			minY = Math.min(minY, at[1]); maxY = Math.max(maxY, at[1]);
		}
	}
	const margin = sizeCells * 0.8 + 2; // a nuvem com o centro fora da tela ainda aparece pela metade
	const i0 = Math.floor((minX - margin - driftX) / TILE), i1 = Math.floor((maxX + margin - driftX) / TILE);
	const j0 = Math.floor((minY - margin - driftY) / TILE), j1 = Math.floor((maxY + margin - driftY) / TILE);
	diag.area = `${Math.round(maxX - minX)}x${Math.round(maxY - minY)} células, centro ${Math.round(center[0] - px)},${Math.round(center[1] - py)}`;
	const perTile = (Math.max(0, up.count) * TILE * TILE) / AREA;
	const whole = Math.floor(perTile);
	const part = perTile - whole;

	SpriteRenderer.bind3DContext(gl, modelView, projection, fog);
	SpriteRenderer.shadow = 1.0;
	SpriteRenderer.angle = 0;
	SpriteRenderer.offset[0] = 0;
	SpriteRenderer.offset[1] = 0;
	SpriteRenderer.image.palette = null;
	SpriteRenderer.depth = 0;
	SpriteRenderer.zIndex = 0;

	SpriteRenderer.runWithDepth(false, false, false, () => {
		for (let i = i0; i <= i1; i++) {
			for (let j = j0; j <= j1; j++) {
				diag.tiles++;
				const n = whole + (rnd(i, j, 0, 0) < part ? 1 : 0);
				for (let k = 0; k < n; k++) {
					const above = baseH + (rnd(i, j, k, 3) * 2 - 1) * thick; // células acima do personagem
					const gap = camAbove - above;
					if (gap <= 0.5) {
						diag.behindCamera++; // a camada passou da câmera
						continue;
					}
					const near = clamp01((gap - gapCells * 0.35) / gapCells);
					if (near <= 0) {
						diag.nearCamera++;
						continue;
					}
					const x = (i + rnd(i, j, k, 1)) * TILE + driftX;
					const y = (j + rnd(i, j, k, 2)) * TILE + driftY;
					const z = pz + above;
					const s = 0.7 + rnd(i, j, k, 4) * 0.6;
					const at = toScreen(x, y, z, width, height);
					if (!at) {
						diag.behindCamera++;
						continue;
					}
					const reach = (halfPx * s) / at[2];
					if (at[0] < -reach || at[0] > width + reach || at[1] < -reach || at[1] > height + reach) {
						diag.offScreen++;
						continue;
					}
					diag.onScreen++;
					// afinar: cada nuvem tem um número fixo; com keep < 1 somem as de número alto, sumindo devagar (sem piscar)
					const thin = keep >= 1 ? 1 : clamp01((keep - rnd(i, j, k, 8)) / 0.1);
					if (thin <= 0) {
						diag.thinned++;
						continue;
					}
					if (diag.drawn >= MAX_DRAW * 1.25) {
						diag.capped++;
						continue;
					}
					let hole = 1;
					if (holeR > 0 && me) {
						const dist = Math.hypot(at[0] - me[0], at[1] - me[1]);
						hole = soft > 0 ? clamp01((dist - holeR) / soft) : dist > holeR ? 1 : 0;
					}
					const life = 0.65 + 0.35 * Math.sin((tick / 1000) * (0.15 + rnd(i, j, k, 5) * 0.2) + rnd(i, j, k, 6) * Math.PI * 2);
					const alpha = (up.alpha / 100) * life * near * hole * thin;
					if (alpha <= 0.01) {
						if (hole <= 0.01) diag.hole++;
						else diag.faint++;
						continue;
					}
					SpriteRenderer.color[0] = r;
					SpriteRenderer.color[1] = g;
					SpriteRenderer.color[2] = b;
					SpriteRenderer.color[3] = Math.min(1, alpha);
					SpriteRenderer.size[0] = up.size * 5 * s;
					SpriteRenderer.size[1] = up.size * 5 * s;
					const t = (rnd(i, j, k, 7) * 4) | 0;
					SpriteRenderer.image.texture = textures[t] || textures.find(Boolean); // nuvem cuja textura ainda não chegou usa outra
					SpriteRenderer.position[0] = x;
					SpriteRenderer.position[1] = y;
					SpriteRenderer.position[2] = z;
					SpriteRenderer.render();
					diag.drawn++;
				}
			}
		}
	});
	SpriteRenderer.unbind(gl);
	// o afinamento do próximo quadro segue o que coube na tela neste, aos poucos
	const want = diag.onScreen > MAX_DRAW ? MAX_DRAW / diag.onScreen : 1;
	keep += (want - keep) * Math.min(1, dt * 2);
	if (want >= 1 && keep > 0.999) keep = 1;
	diag.keep = Math.round(keep * 100) / 100;
}

/** O contexto do WebGL voltou: carrega as texturas de novo */
export function reset() {
	textures.length = 0;
	loading = false;
}

export default { render, reset, activeHere };
