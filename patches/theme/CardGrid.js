/**
 * CardGrid: cards em quantas colunas couberem na largura da janela (#1496, fileiras alinhadas na #1509).
 *
 *   import CardGrid from 'UI/Components/UiTheme/CardGrid.js';
 *   CardGrid.show(caixa, nodes, { wide: true });
 *
 * `caixa` é um <div> sem padding dentro da área que rola; ela ganha a classe `ui-cards`. Largura mínima do card: `--min` no CSS da janela
 * (padrão 306px); espaço: `--gap` (10px). `wide: true` deixa o card com a classe `wide` ocupar duas colunas (quando há duas), e os
 * seguintes tampam o buraco; com `false` todos têm a mesma largura.
 *
 * Toda fileira começa e termina na mesma altura. Para as partes de dentro também (título com título, cartas com cartas), dê ao card
 * no CSS da janela `display:grid; grid-row:span N; grid-template-rows:subgrid`, com N = quantos filhos ele tem, sempre os mesmos.
 *
 * Chame `show` sempre que a lista mudar, com os nodes de antes para o que não mudou: só entra na página o que é diferente, e um card
 * trocado por outro no mesmo lugar não mexe nos vizinhos.
 */
const px = (box, name, base) => parseFloat(getComputedStyle(box).getPropertyValue(name)) || base;

/** Quantas colunas cabem. */
export function columnsFor(width, min, gap) {
	return Math.max(1, Math.floor((width + gap) / (min + gap)));
}

const states = new WeakMap();   // caixa -> { nodes, wide }
/** Duas colunas para o card `wide` só quando há duas: numa só, o `span 2` criaria uma coluna fora da caixa. */
function fit(box) {
	box.classList.toggle('two', states.get(box).wide && columnsFor(box.clientWidth, px(box, '--min', 306), px(box, '--gap', 10)) > 1);
}

const CardGrid = {
	show(box, nodes, { wide = true } = {}) {
		const old = states.get(box)?.nodes;
		if (!old) {
			box.classList.add('ui-cards');
			new ResizeObserver(() => { if (box.clientWidth) fit(box); }).observe(box);
		}
		states.set(box, { nodes: [...nodes], wide });
		fit(box);
		const keep = new Set(nodes), before = new Set(old), changed = nodes.map((n, i) => i).filter(i => nodes[i] !== old?.[i]);
		// mesma lista com alguns refeitos: troca no lugar
		if (old && old.length === nodes.length && changed.every(i => !keep.has(old[i]) && !before.has(nodes[i]))) for (const i of changed) old[i].replaceWith(nodes[i]);
		else box.replaceChildren(...nodes);
	},
};
export default CardGrid;
