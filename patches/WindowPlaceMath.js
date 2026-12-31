/**
 * UI/WindowPlaceMath.js — contas da posição das janelas por tamanho de tela (épico 41, #582-#585).
 *
 * Puro: sem import, sem DOM, sem localStorage. Usado pelo UI/WindowPlace.js e testado em node
 * (scripts/test-posicoes.mjs). Plano e regras: ro-source/POSICOES-PROJECT.md.
 *
 * Âncora = a referência mais próxima em cada eixo e a distância até ela:
 *   h: 'L' (borda esquerda) | 'C' (centro) | 'R' (borda direita)   dx: px (no centro, com sinal)
 *   v: 'T' (topo)           | 'M' (meio)   | 'B' (base)            dy: px (no meio, com sinal)
 *
 * Estado salvo (Preferences 'Posicoes'):
 *   { on, porTela, guia, geral: { Janela: âncora }, escalas: { Widget: 125 },
 *     telas: { '5120x1440': { usada, janelas: { Janela: âncora }, tamanhos: { Widget: {...} }, escalas: { Widget: 125 } } },
 *     legado: { Janela: {...} } }
 * `tamanhos` (#1362): só widgets redimensionáveis (component.placeSize); o conteúdo é do widget (colunas, linhas, px, modo).
 * `escalas` (#1753): o tamanho em % que o jogador escolheu para cada widget (UI/WidgetSize.js); quem está em 100% não aparece.
 */

/** Até esta distância da borda a janela está colada nela (o mesmo ímã do GUIComponent). */
export const SNAP = 10;
/** Borda e centro quase à mesma distância: fica com o centro (a barra centralizada não pula para a borda). */
export const TIE = 16;
/** Diferença de tamanho que ainda conta como "a mesma tela" (modo janela muda alguns px). */
export const TOL = 64;
/** Quantas telas ficam lembradas; sai a usada há mais tempo. */
export const MAX_SCREENS = 8;

const H_KEYS = ['L', 'C', 'R'];
const V_KEYS = ['T', 'M', 'B'];
const V_OF = { L: 'T', C: 'M', R: 'B' };
const H_OF = { T: 'L', M: 'C', B: 'R' };

/** Um eixo: [referência 'L'|'C'|'R', distância]. `a` = início, `size` = tamanho da janela, `S` = tamanho da tela. */
export function axisOf(a, size, S) {
	const near = a, far = S - (a + size), mid = Math.round(a + size / 2 - S / 2);
	if (near <= SNAP) return ['L', 0];
	if (far <= SNAP) return ['R', 0];
	const edge = near <= far ? ['L', Math.round(near)] : ['R', Math.round(far)];
	return Math.abs(mid) <= Math.min(near, far) + TIE ? ['C', mid] : edge;
}

/** Onde começa a janela num eixo, dada a referência e a distância. */
export function axisPlace(k, d, size, S) {
	return k === 'L' ? d : k === 'R' ? S - size - d : S / 2 + d - size / 2;
}

/** Âncora de uma janela em (x, y) com tamanho w × h, numa tela W × H. */
export function anchorOf(x, y, w, h, W, H) {
	const [hk, dx] = axisOf(x, w, W), [vk, dy] = axisOf(y, h, H);
	return { h: hk, dx, v: V_OF[vk], dy };
}

/** [x, y] da janela w × h numa tela W × H, pela âncora. Pode sair da tela: quem chama põe para dentro (ClampToViewport). */
export function placeOf(a, w, h, W, H) {
	return [Math.round(axisPlace(a.h, a.dx, w, W)), Math.round(axisPlace(H_OF[a.v], a.dy, h, H))];
}

export function validAnchor(a) {
	return !!a && H_KEYS.includes(a.h) && V_KEYS.includes(a.v) && Number.isFinite(a.dx) && Number.isFinite(a.dy);
}

/** Texto curto da âncora ("direita 0 · meio +105"), para a guia e a janela de configuração. */
export function anchorText(a) {
	if (!validAnchor(a)) return '';
	const sign = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
	const hx = { L: `esquerda ${a.dx}`, R: `direita ${a.dx}`, C: `centro ${sign(a.dx)}` }[a.h];
	const vy = { T: `topo ${a.dy}`, B: `base ${a.dy}`, M: `meio ${sign(a.dy)}` }[a.v];
	return `${hx} · ${vy}`;
}

export const screenKey = (W, H) => `${Math.round(W)}x${Math.round(H)}`;
export function parseKey(key) {
	const m = /^(\d+)x(\d+)$/.exec(String(key));
	return m ? [+m[1], +m[2]] : null;
}

/** A tela lembrada que vale para W × H: a exata, ou a mais próxima até TOL px em cada eixo; senão null. */
export function nearestScreen(telas, W, H, tol = TOL) {
	let best = null, bd = Infinity;
	for (const key of Object.keys(telas || {})) {
		const size = parseKey(key);
		if (!size) continue;
		const dw = Math.abs(size[0] - W), dh = Math.abs(size[1] - H);
		if (dw <= tol && dh <= tol && dw + dh < bd) { best = key; bd = dw + dh; }
	}
	return best;
}

const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

/** Estado novo ou consertado (campos que faltam, âncoras inválidas fora). */
export function normalize(state) {
	const s = state && typeof state === 'object' ? state : {};
	if (typeof s.on !== 'boolean') s.on = true;
	if (typeof s.porTela !== 'boolean') s.porTela = true;
	if (typeof s.guia !== 'boolean') s.guia = true;
	for (const field of ['geral', 'telas', 'legado', 'escalas']) if (!s[field] || typeof s[field] !== 'object' || Array.isArray(s[field])) s[field] = {};
	for (const [name, a] of Object.entries(s.geral)) if (!validAnchor(a)) delete s.geral[name];
	cleanScales(s.escalas);
	for (const [key, t] of Object.entries(s.telas)) {
		if (!parseKey(key) || !t || typeof t !== 'object' || !t.janelas || typeof t.janelas !== 'object') { delete s.telas[key]; continue; }
		if (!Number.isFinite(t.usada)) t.usada = 0;
		if (!isObject(t.tamanhos)) t.tamanhos = {};
		for (const [name, size] of Object.entries(t.tamanhos)) if (!isObject(size)) delete t.tamanhos[name];
		if (!isObject(t.escalas)) t.escalas = {};
		cleanScales(t.escalas);
		for (const [name, a] of Object.entries(t.janelas)) if (!validAnchor(a)) delete t.janelas[name];
	}
	return s;
}

/**
 * A âncora que vale para a janela `name` numa tela W × H.
 * Devolve { anchor, screen } (screen = chave da tela lembrada usada, ou null = âncora geral), ou null se não houver nenhuma.
 */
export function anchorFor(state, name, W, H) {
	if (state.porTela) {
		const key = nearestScreen(state.telas, W, H);
		const a = key && state.telas[key].janelas[name];
		if (a) return { anchor: a, screen: key };
	}
	const a = state.geral[name];
	return a ? { anchor: a, screen: null } : null;
}

/**
 * Lembra a âncora de `name` na tela `key`. Tela nova nasce com a disposição inteira que valia nela (cópia da geral),
 * por isso esta função roda ANTES de a geral mudar. Mantém no máximo MAX_SCREENS telas.
 */
export function rememberScreen(state, key, name, anchor, now = Date.now()) {
	touchScreen(state, key, now).janelas[name] = { ...anchor };
	return key;
}

/** A tela `key`, criada se for nova (com a disposição geral de agora), marcada como a usada por último. */
function touchScreen(state, key, now) {
	const t = state.telas[key] ||= { usada: now, janelas: structuredClone(state.geral), tamanhos: {}, escalas: { ...state.escalas } };
	t.usada = now;
	const keys = Object.keys(state.telas).sort((p, q) => state.telas[q].usada - state.telas[p].usada);
	for (const old of keys.slice(MAX_SCREENS)) delete state.telas[old];
	return t;
}

// ---- tamanho dos widgets redimensionáveis, por tela (#1362)

export const sameSize = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** O jogador mudou o tamanho do widget: vale só para a tela W × H (as outras ficam com o delas). */
export function recordSize(state, name, size, W, H, now = Date.now()) {
	if (!state.porTela || !isObject(size)) return false;
	touchScreen(state, nearestScreen(state.telas, W, H) || screenKey(W, H), now).tamanhos[name] = structuredClone(size);
	return true;
}

/**
 * O widget apareceu (ou a tela mudou) com o tamanho `now`. Devolve:
 *   { apply: tamanho }  esta tela lembra outro tamanho: o widget deve voltar a ele;
 *   { stored: true }    a tela é lembrada, mas ainda não tinha o tamanho deste widget: guardou o de agora;
 *   null                nada a fazer (igual, desligado, ou tela ainda não lembrada: o widget fica como está).
 */
export function sizeFor(state, name, now, W, H) {
	const key = state.porTela ? nearestScreen(state.telas, W, H) : null;
	if (!key || !isObject(now)) return null;
	const sizes = state.telas[key].tamanhos ||= {};
	if (!sizes[name]) { sizes[name] = structuredClone(now); return { stored: true }; }
	return sameSize(sizes[name], now) ? null : { apply: structuredClone(sizes[name]) };
}

// ---- tamanho em % de cada widget, por tela (#1753)

/** Menor, maior e passo do tamanho, em %. */
export const SCALE = { min: 50, max: 200, step: 5 };
/** Um tamanho válido: múltiplo de 5 entre 50 e 200. O que não é número vira 100. */
export function cleanScale(value) {
	const n = Math.round(Number(value) / SCALE.step) * SCALE.step;
	return Number.isFinite(n) && n > 0 ? Math.max(SCALE.min, Math.min(SCALE.max, n)) : 100;
}
function cleanScales(all) {
	for (const [name, value] of Object.entries(all)) { const n = cleanScale(value); if (n === 100) delete all[name]; else all[name] = n; }
}
/** Os tamanhos que valem numa tela W × H: { Widget: % }. Tela ainda não lembrada: os da última escolha, como a posição geral. */
export function scalesFor(state, W, H) {
	const key = state.on && state.porTela ? nearestScreen(state.telas, W, H) : null;
	return (key ? state.telas[key].escalas : state.escalas) || {};
}
/** O jogador escolheu o tamanho do widget: vale nesta tela, e nas que ainda não são lembradas. */
export function recordScale(state, name, value, W, H, now = Date.now()) {
	const n = cleanScale(value), put = all => { if (n === 100) delete all[name]; else all[name] = n; };
	// a tela nova nasce antes de a escolha geral mudar, como no recordMove
	if (state.on && state.porTela) put(touchScreen(state, nearestScreen(state.telas, W, H) || screenKey(W, H), now).escalas ||= {});
	put(state.escalas);
	return n;
}

/** O jogador soltou a janela: lembra na tela atual (se ligado) e muda a âncora geral. */
export function recordMove(state, name, anchor, W, H, now = Date.now()) {
	if (state.porTela) rememberScreen(state, nearestScreen(state.telas, W, H) || screenKey(W, H), name, anchor, now);
	state.geral[name] = { ...anchor };
	if (!state.legado[name]) state.legado[name] = { novo: true };
}

/**
 * Migração de uma posição salva no jeito antigo (x/y absolutos, ímã) para âncora (#584).
 *
 * saved:  { x, y, w, h, magnet?: { TOP, BOTTOM, LEFT, RIGHT } } (w/h = tamanho na tela agora)
 * screen: [W, H] da área do jogo agora; monitor: [W, H] do monitor (screen.availWidth/availHeight)
 *
 * A âncora é calculada contra a tela onde a posição cabia: a atual; senão o monitor; senão o menor tamanho em que caberia.
 * Devolve { anchor, screen: [W, H], other } (other = veio de outra tela, maior que a atual).
 */
export function migrateFrom(saved, screen, monitor) {
	const [W, H] = screen;
	const x = Math.max(0, saved.x), y = Math.max(0, saved.y), { w, h } = saved;
	const fits = (SW, SH) => x + w <= SW + 1 && y + h <= SH + 1;
	let S = [W, H], other = false;
	if (!fits(W, H)) {
		other = true;
		S = [Math.max(W, monitor?.[0] || 0), Math.max(H, monitor?.[1] || 0)];
		if (x + w > S[0]) S[0] = Math.ceil(x + w);
		if (y + h > S[1]) S[1] = Math.ceil(y + h);
	}
	const anchor = anchorOf(x, y, w, h, S[0], S[1]);
	const m = saved.magnet || {};
	if (m.LEFT) { anchor.h = 'L'; anchor.dx = 0; } else if (m.RIGHT) { anchor.h = 'R'; anchor.dx = 0; }
	if (m.TOP) { anchor.v = 'T'; anchor.dy = 0; } else if (m.BOTTOM) { anchor.v = 'B'; anchor.dy = 0; }
	return { anchor, screen: S, other };
}
