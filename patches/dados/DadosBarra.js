/**
 * UI/Components/DadosBasicos/DadosBarra.js — os dados básicos presos à barra de atalhos (#1769): HP e SP saem do losango do meio para as pontas, AP embaixo
 * do SP, os três com o número dentro, níveis nas pontas, peso e zeny embaixo deles. Prévia aprovada: ro-source/docs/hud-nova/preview.html ("Abraçando o losango").
 *
 * Aqui ficam a conta (pura, `lugar`) e o HTML. Quem pinta os números é o DadosBasicos.js, com a mesma função do canto; quem prende a peça e a leva junto
 * (lugar, tamanho e tema) é o HotBar.js, por `prende()`. A barra de buffs desvia sozinha: a peça conta no `ancora()` da barra.
 */
import css from './DadosBarra.css?raw';

const HP = 16, MARGEM = 5, LADO = 38;
/**
 * Onde fica cada parte, em px da barra a 100%. L = lugares() do HotBarMath. embaixo = a barra está na metade de cima da tela, e a peça vai para baixo dela;
 * fechada = a barra está escondida (0 linhas), e a peça desce para o lugar dela. Devolve { y, dentro, meia, ladoY, topo, pe }.
 */
export function lugar(L, { embaixo = false, fechada = false } = {}) {
	// com número ímpar de colunas a barra tem um lado maior: cada metade tem a sua medida
	const e = L.centro - L.esq, dir = L.dir - L.centro, ys = L.slots.map(s => s.y), alto = Math.min(...ys), d = L.meio && !fechada ? L.meio.d / 2 : 0, cy = L.meio ? L.meio.y + d : 0;
	if (fechada || embaixo) {
		const y = fechada ? L.h - LADO + 6 : L.h + 14, ladoY = y - 12;
		return { y, dentro: 8, esq: e, dir, ladoY, topo: fechada ? ladoY : 0, pe: Math.max(L.h, ladoY + LADO) };
	}
	const y = alto - MARGEM - HP;
	// o losango aparece por cima dos espaços? Então as barras param antes dele; com três linhas ou mais, elas quase se encontram
	const abraca = d > 0 && cy - d < y + HP, dentro = abraca ? d - 14 : 8;
	// com uma linha só, os botões da direita e o cadeado com o FPS chegam à altura do texto: o texto sobe
	const botoes = Math.min(L.fps ? L.fps.y : Infinity, L.pot ? L.pot.y : Infinity, L.auto ? L.auto.y - 8 : Infinity), ladoY = Math.min(y - 12, botoes - LADO);
	return { y, dentro, esq: e, dir, ladoY, topo: Math.min(ladoY, y - 10), pe: L.h };
}

const vida = (k, cls) => `<div class="vida ${cls} peca" data-b="${k}"><i><s></s><em></em></i></div>`;
/** Cria a peça. `menu(x, y)` abre o menu do botão direito. */
export function cria({ nivel, peso, zeny, menu }) {
	const no = document.createElement('div');
	no.className = 'presa';
	no.innerHTML = `${vida('hp', 'volta')}${vida('sp', '')}${vida('ap', 'texto')}
		<div class="lado esq peca"><div>${nivel('base')}</div><div class="extra">${peso}</div></div><div class="lado dir peca"><div>${nivel('classe')}</div><div class="extra">${zeny}</div></div>`;
	return { no, css, menu,
		/** Chamada pelo HotBar a cada arrumação. Devolve quanto a peça passa da barra: { topo, pe }. */
		poe(L, op) {
			const p = lugar(L, op);
			for (const [n, v] of [['--we', p.esq - p.dentro], ['--wd', p.dir - p.dentro], ['--dentro', p.dentro], ['--esq', p.esq], ['--dir', p.dir], ['--x', L.centro], ['--y', p.y], ['--ly', p.ladoY]]) no.style.setProperty(n, `${v}px`);
			return p;
		} };
}
