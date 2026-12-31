/**
 * UI/Components/ShortCut/HotBarArte.js — desenhos da barra de atalhos (#1759, #1760), em SVG: seguem as cores do tema e não borram em nenhum tamanho.
 * As cores vêm de variáveis: --g (moldura: dourado ou o destaque do tema), --gd (a sombra dela) e --ec (estado do Auto Caça). Quem as define é o HotBar.css.
 */
const losango = r => `0,${-r} ${r},0 0,${r} ${-r},0`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
let serie = 0;   // cada desenho tem os seus degradês
const ouro = id => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="color-mix(in srgb, var(--g) 65%, white)"/><stop offset=".45" stop-color="var(--g)"/><stop offset="1" stop-color="var(--gd)"/></linearGradient>`;
const ponta = (id, x, y) => `<polygon points="${x},${y - 7} ${x + 5},${y} ${x},${y + 7} ${x - 5},${y}" fill="url(#${id})" stroke="black" stroke-width=".8"/>`;

/** Espada na diagonal dentro de uma seta que dá a volta: a mesma figura do ícone do Auto Caça. */
const FIGURA = '<path class="gira" d="M10.4-5.6A11.8 11.8 0 1 0 11.7 1.6M11-10.6v5.4H5.6"/><path d="M4.5-3.5l-6.5 6.5M-3.5.5l4 4M-4 5l-1.6 1.6"/>';
const POCAO = '<path class="g" d="M-3-9.5h6M-2-9v4.500l-5.200 8.200A2.800 2.800 0 0 0-4.800 8h9.600a2.800 2.800 0 0 0 2.400-4.300L2-4.500V-9M-5.200 2.200h10.400"/>';

/** Losango do Auto Caça: a pedra, o anel e a aura têm a cor do estado; a tecla fica numa plaquinha na ponta de baixo. */
export function losangoAuto(tecla = '') {
	const o = `hb-o${++serie}`, p = `hb-p${serie}`, a = `hb-a${serie}`, w = Math.max(20, 9 + tecla.length * 8);
	return `<svg viewBox="-70 -70 140 140" aria-hidden="true"><defs>${ouro(o)}
	<radialGradient id="${p}" cy=".42"><stop offset="0" stop-color="color-mix(in srgb, var(--ec) 62%, black)"/><stop offset=".6" stop-color="color-mix(in srgb, var(--ec) 34%, black)"/><stop offset="1" stop-color="color-mix(in srgb, var(--ec) 10%, black)"/></radialGradient>
	<radialGradient id="${a}"><stop offset=".5" stop-color="var(--ec)" stop-opacity=".8"/><stop offset="1" stop-color="var(--ec)" stop-opacity="0"/></radialGradient></defs>
	<circle class="aura" r="88" fill="url(#${a})"/>
	<polygon class="caixa" points="${losango(66)}" stroke="url(#${o})" stroke-width="2.6"/>
	<polygon points="${losango(58)}" fill="none" stroke="color-mix(in srgb, var(--ec) 26%, transparent)" stroke-width="4.5"/>
	<polygon class="giro" points="${losango(58)}" pathLength="100" fill="none" stroke="var(--ec)" stroke-width="4.5"/>
	<polygon points="${losango(51)}" fill="url(#${p})" stroke="url(#${o})" stroke-width="1.8"/>
	<path d="M0-49-49 0H0z" fill="white" opacity=".07"/><path d="M0 49 49 0H0z" fill="black" opacity=".22"/>
	<g class="fig" transform="translate(0 -9) scale(1.8)">${FIGURA}</g><text class="tx" y="29"></text>
	${ponta(o, 0, -66)}${ponta(o, 66, 0)}${ponta(o, -66, 0)}
	${tecla ? `<rect class="caixa" x="${-w / 2}" y="51" width="${w}" height="19" rx="4" stroke="url(#${o})" stroke-width="1.6"/><text class="tk" y="65.5">${esc(tecla)}</text>` : ponta(o, 0, 66)}</svg>`;
}
/** Moldura do atalho em destaque: o AP corre em volta (--ap, de 0 a 100). */
export function losangoAp() {
	const o = `hb-o${++serie}`, p = `hb-p${serie}`, a = `hb-a${serie}`;
	return `<svg viewBox="-70 -70 140 140" aria-hidden="true"><defs>${ouro(o)}
	<radialGradient id="${p}"><stop offset="0" stop-color="color-mix(in srgb, var(--ui-trait) 70%, black)"/><stop offset="1" stop-color="color-mix(in srgb, var(--ui-trait) 14%, black)"/></radialGradient>
	<radialGradient id="${a}"><stop offset=".5" stop-color="var(--ui-trait)" stop-opacity=".8"/><stop offset="1" stop-color="var(--ui-trait)" stop-opacity="0"/></radialGradient></defs>
	<circle class="aura" r="88" fill="url(#${a})"/>
	<polygon class="caixa" points="${losango(66)}" stroke="url(#${o})" stroke-width="2.6"/>
	<polygon points="${losango(58)}" fill="none" stroke="color-mix(in srgb, var(--ui-trait) 22%, transparent)" stroke-width="5"/>
	<polygon class="ap" points="${losango(58)}" pathLength="100" fill="none" stroke="var(--ui-trait)" stroke-width="5"/>
	<polygon points="${losango(51)}" fill="url(#${p})" stroke="url(#${o})" stroke-width="1.8"/>
	${ponta(o, 0, -66)}${ponta(o, 66, 0)}${ponta(o, 0, 66)}${ponta(o, -66, 0)}</svg>`;
}
/** Botão pequeno ao lado da barra. */
export const losangoPequeno = fig => `<svg viewBox="-27 -27 54 54" aria-hidden="true"><polygon class="fd" points="${losango(25)}"/><polygon class="fi" points="${losango(21.5)}"/><polygon class="giro" points="${losango(25)}" pathLength="100"/>${fig === 'auto' ? `<g class="fig" transform="scale(.82)">${FIGURA}</g>` : POCAO}</svg>`;
export const cadeado = on => `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="${on ? 'M8 11V8a4 4 0 0 1 8 0v3' : 'M8 11V7a4 4 0 0 1 7.6-1.7'}"/><path d="M12 14.5v2"/></svg>`;

/** O fio embaixo da barra e, com losango, as asas dele. `L` = lugares(). */
export function enfeite(L, asas) {
	const o = `hb-o${++serie}`, f = `hb-f${serie}`, { x1, x2, y } = L.fio;
	const pena = (x0, y0, cx, cy, xf, yf, w) => `<path d="M${x0} ${y0}Q${cx} ${cy} ${xf} ${yf}Q${cx + w * .4} ${cy + w} ${x0 + w * .5} ${y0 + w}Z"/>`;
	const lado = pena(10, -62, 40, -76, 108, -71, 7) + pena(22, -51, 48, -66, 92, -62, 6) + pena(34, -40, 54, -53, 78, -51, 5) + pena(12, 60, 40, 72, 100, 69, -6) + pena(24, 49, 48, 62, 84, 60, -5) + pena(36, 37, 54, 50, 74, 49, -4)
		+ '<circle cx="113" cy="-71" r="2.400"/><circle cx="105" cy="69" r="2"/>';
	const m = L.meio, gomo = x => `<polygon points="${x},${y - 3} ${x + 7},${y} ${x},${y + 3} ${x - 7},${y}"/>`;
	return `<svg width="${L.w}" height="${L.h}" aria-hidden="true"><defs>
	<linearGradient id="${o}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="color-mix(in srgb, var(--g) 70%, white)"/><stop offset="1" stop-color="var(--gd)"/></linearGradient>
	<linearGradient id="${f}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="0" x2="${x2}" y2="0"><stop offset="0" stop-color="var(--g)"/><stop offset=".5" stop-color="var(--g)" stop-opacity=".25"/><stop offset="1" stop-color="var(--g)"/></linearGradient></defs>
	<path d="M${x1} ${y}H${x2}" stroke="url(#${f})" stroke-width="1.4"/><g fill="url(#${o})" stroke="black" stroke-width=".6">${gomo(x1)}${gomo(x2)}</g>
	${asas && m ? `<g class="asas" transform="translate(${m.x + m.d / 2} ${m.y + m.d / 2}) scale(${m.d / 140})" fill="url(#${o})" stroke="black" stroke-width=".7">${lado}<g transform="scale(-1 1)">${lado}</g></g>` : ''}</svg>`;
}
