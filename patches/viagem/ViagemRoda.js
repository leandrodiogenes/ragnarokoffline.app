/**
 * Roda da Viagem (#1715): os 8 primeiros pontos em volta do ponteiro, o 1 no topo e os outros em sentido horário.
 *
 * - O meio é vazio de propósito (decisão do usuário): é onde o ponteiro está quando a roda abre, então ali nada é escolhido e soltar só fecha.
 * - Nada é escolhido até o ponteiro andar FIRM px: perto da borda da tela a roda abre deslocada e uma fatia nasce embaixo dele.
 * - Presa (`open(true)`: toque, botão, tecla própria): fica aberta até tocar num destino, no meio ou fora. Solta (tecla segurada): soltar viaja.
 *   Não pode depender só de segurar tecla: no tablet pelo Moonlight isso não chega.
 * - Aparece pronta, sem deslizar nem quicar.
 */
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import V, { cell } from './Viagem.js';
import { thumb } from './ViagemMapa.js';

const MAX = 8, SIZE = 460, HALF = SIZE / 2, OUT = 226, IN = 72, MID = 152, FIRM = 24;
const CSS = `
:host { all: initial; }
.shade { position: fixed; inset: 0; touch-action: none; }
.w { position: fixed; width: ${SIZE}px; height: ${SIZE}px; margin: -${HALF}px 0 0 -${HALF}px; pointer-events: none; user-select: none; -webkit-user-select: none; font: 600 calc(var(--ui-fs) - 1px)/1.2 var(--ui-font); color: var(--ui-tx); }
svg { position: absolute; inset: 0; width: 100%; height: 100%; filter: drop-shadow(0 6px 18px rgba(0, 0, 0, .45)); } /* tema:sobre-o-jogo */
path { fill: var(--ui-bg); stroke: var(--ui-line-2); stroke-width: 1.5; fill-rule: evenodd; }
path.on { fill: var(--ui-ac); }
.s { position: absolute; width: 112px; margin: -49px 0 0 -56px; text-align: center; }
.s canvas { width: 56px; height: 56px; border-radius: 50%; border: 2px solid var(--ui-line-2); display: block; margin: 0 auto 4px; box-sizing: border-box; }
.s span, .s small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.s small { font-weight: 400; font-size: calc(var(--ui-fs) - 2px); color: var(--ui-tx-2); font-variant-numeric: tabular-nums; }
.s.on, .s.on small { color: var(--ui-on-ac); }
@container style(--ro-game-cursor: on) { * { cursor: none !important; } }
`;
let host = null, root = null, center = [0, 0], from = null, picked = null, list = [], isOpen = false, sticky = false;
let mouse = [window.innerWidth / 2, window.innerHeight / 2];
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

function ensure() {
	if (host?.isConnected) return;
	host = el('div');
	host.id = 'ViagemRoda';
	host.setAttribute('data-ui-touch', '');   // dedo e caneta: sem isto o toque vira clique no chão (#1709)
	host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483050;display:none';
	root = host.attachShadow({ mode: 'open' });
	const style = el('style');
	style.textContent = CSS;
	root.append(style, el('div', 'shade'), el('div', 'w'));
	for (const t of ['mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'pointerdown', 'pointerup', 'wheel']) host.addEventListener(t, e => { e.stopPropagation(); if (t === 'contextmenu') e.preventDefault(); });
	const shade = root.querySelector('.shade');
	shade.addEventListener('pointerdown', e => { from = null; mouse = [e.clientX, e.clientY]; aim(); });
	shade.addEventListener('click', e => choose(e.clientX, e.clientY));
	shade.addEventListener('contextmenu', () => close());
	document.body.append(host);
	if (!document.getElementById('hovercard-cursor-css')) {   // a seta do jogo por cima da camada, como no PopupMenu
		const top = el('style');
		top.id = 'hovercard-cursor-css';
		top.textContent = 'body > .cursor { z-index: 2147483646 !important; }';
		document.head.append(top);
	}
}
const at = (r, a) => `${HALF + r * Math.sin(a)} ${HALF - r * Math.cos(a)}`;
const slice = (i, n) => {
	if (n === 1) return `M${at(OUT, 0)}A${OUT} ${OUT} 0 1 1 ${at(OUT, -.001)}ZM${at(IN, 0)}A${IN} ${IN} 0 1 1 ${at(IN, -.001)}Z`;
	const a = (i - .5) / n * 2 * Math.PI, b = (i + .5) / n * 2 * Math.PI;
	return `M${at(OUT, a)}A${OUT} ${OUT} 0 0 1 ${at(OUT, b)}L${at(IN, b)}A${IN} ${IN} 0 0 0 ${at(IN, a)}Z`;
};
/** Abre no ponteiro (ou em `point`). Sem pontos: devolve false. */
export function open(stay = false, point = null) {
	list = V.pts.slice(0, MAX);
	if (!list.length) return false;
	ensure();
	if (point) mouse = point;
	const need = HALF + 6, fit = (v, size) => (size < 2 * need ? size / 2 : Math.max(need, Math.min(size - need, v)));
	center = [fit(mouse[0], window.innerWidth), fit(mouse[1], window.innerHeight)];
	from = mouse;
	sticky = stay;
	const w = root.querySelector('.w');
	w.style.left = `${center[0]}px`;
	w.style.top = `${center[1]}px`;
	w.innerHTML = `<svg viewBox="0 0 ${SIZE} ${SIZE}">${list.map((_p, i) => `<path d="${slice(i, list.length)}"/>`).join('')}</svg>`;
	list.forEach((p, i) => {
		const a = i / list.length * 2 * Math.PI, s = el('div', 's'), c = V.cellOf(p);
		s.style.left = `${HALF + MID * Math.sin(a)}px`;
		s.style.top = `${HALF - MID * Math.cos(a)}px`;
		s.append(thumb(112, p.map, c, V.groupOf(p).c), el('span', '', p.name), el('small', '', p.key ? Hotkeys.label(p.key) : `${i + 1}`));
		s.title = `${p.map} ${c ? cell(...c) : ''}`;
		w.append(s);
	});
	host.style.display = '';
	isOpen = true;
	aim();
	return true;
}
export function close() { isOpen = false; picked = null; if (host) host.style.display = 'none'; }
export const shown = () => isOpen;
function aim() {
	const dx = mouse[0] - center[0], dy = mouse[1] - center[1], d = Math.hypot(dx, dy), n = list.length;
	if (from && Math.hypot(mouse[0] - from[0], mouse[1] - from[1]) > FIRM) from = null;
	const i = from || d < IN || (sticky && d > OUT + 6) ? -1 : Math.round(Math.atan2(dx, -dy) / 2 / Math.PI * n + n) % n;
	root.querySelectorAll('path').forEach((p, j) => p.classList.toggle('on', j === i));
	root.querySelectorAll('.s').forEach((s, j) => s.classList.toggle('on', j === i));
	picked = i < 0 ? null : list[i];
}
/** Um toque ou clique: viaja se caiu numa fatia; no meio ou fora, só fecha. */
export function choose(x, y) {
	from = null;
	mouse = [x, y];
	aim();
	release();
}
/** A tecla foi solta: viaja para a fatia acesa, se houver. */
export function release() { const p = picked; close(); if (p) V.go(p); }

window.addEventListener('pointermove', e => { mouse = [e.clientX, e.clientY]; if (isOpen) aim(); }, { capture: true, passive: true });
window.addEventListener('blur', () => { if (isOpen) close(); });
window.addEventListener('resize', () => { if (isOpen) close(); });
window.addEventListener('keydown', e => {   // com a roda aberta, os números escolhem
	const n = isOpen && !e.altKey && !e.ctrlKey && !e.shiftKey && /^(?:Digit|Numpad)([1-8])$/.exec(e.code), p = n && list[n[1] - 1];
	if (!p) return;
	e.preventDefault();
	e.stopImmediatePropagation();
	close();
	V.go(p);
}, true);
(globalThis.__escapeLayers ||= []).push({ isOpen: () => isOpen, close });
export default { open, close, choose, release, shown };
