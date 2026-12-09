/**
 * DropChance — fonte única do jeito de mostrar chance de drop nas janelas nossas (#167).
 *
 * O servidor manda duas chances (Midgard: drop_with_bonus em bestiary.hpp):
 *   base = taxa do servidor (mob_db já com item_rate_*);
 *   mine = com os bônus de drop do personagem agora, a mesma conta do @mobinfo (mob_getdroprate).
 * A tela mostra `mine` e, quando difere, "sem bônus <base>".
 *
 * Unidades: 'c' = 0,01% (o rate do mob_db, Álbum, Caçadas antigas); 'm' = 0,001% (Bestiário, Arsenal, Forja).
 *
 *   import DropChance from 'UI/Components/DropChance/DropChance.js';
 *   DropChance.percent(10, 'c')          -> "0,1%"
 *   DropChance.text(100, 200, 'm')       -> "0,2% (sem bônus 0,1%)"
 *   DropChance.node(100, 200, 'm')       -> <span class="drop-chance">0,2%<small>sem bônus 0,1%</small></span>
 */
const TITLE = 'Com os seus bônus de drop agora (a mesma conta do @mobinfo)';

/** Chance em texto ("0,05%"). Até 3 casas abaixo de 0,01%; até 2 no resto. */
export function percent(value, unit = 'm') {
	const v = (Number(value) || 0) / (unit === 'c' ? 100 : 1000);
	return `${v.toLocaleString('pt-BR', { maximumFractionDigits: v && v < 0.01 ? 3 : 2 })}%`;
}

/** "0,2%" ou "0,2% (sem bônus 0,1%)". */
export function text(base, mine = base, unit = 'm') {
	return mine !== base ? `${percent(mine, unit)} (sem bônus ${percent(base, unit)})` : percent(base, unit);
}

/** Elemento com a chance e, se difere, a do servidor embaixo (a janela estiliza `.drop-chance small`). */
export function node(base, mine = base, unit = 'm', className = 'drop-chance') {
	const span = document.createElement('span');
	span.className = className;
	span.textContent = percent(mine, unit);
	span.title = mine !== base ? `${TITLE}. Sem bônus: ${percent(base, unit)}` : 'Chance com a taxa do servidor';
	if (mine !== base) {
		const small = document.createElement('small');
		small.textContent = `sem bônus ${percent(base, unit)}`;
		span.append(small);
	}
	return span;
}

export default { percent, text, node };
