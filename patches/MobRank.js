/**
 * Rank do Bestiário no nome do monstro, no mapa. Sem imports: EntityDisplay e EntityRender usam
 * este módulo, e o BestiarioWindow preenche (evita import circular).
 */
export const mobRank = {
	ranks: new Map(),   // monstro do catálogo -> 0 a 4; fora dele, sem selo
	always: -1,         // nome sempre visível até este rank; -1 = só com o mouse em cima, 4 = todos
	ask: null           // pede o nome ao servidor (entidade que ainda não tem)
};
const LETTERS = ['-', 'C', 'B', 'A', 'S'];
const COLORS = [['#3a3f36', '#c3ccb8'], ['#5a4a35', '#f0d6ae'], ['#3f5f7c', '#d7ecff'], ['#8a6a18', '#fff0c2'], ['#8c3f74', '#ffe0f5']];   // as da janela
export const rankColors = rank => COLORS[rank] || COLORS[0];   // [fundo, texto]
const isMob = entity => entity && entity.objecttype === entity.constructor.TYPE_MOB;

/** Rank para o selo, ou -1. */
export const rankOfEntity = entity => (isMob(entity) ? mobRank.ranks.get(entity.job) ?? -1 : -1);

/** O nome deve aparecer sem o mouse em cima? */
export function nameAlways(entity) {
	if (mobRank.always < 0 || !isMob(entity) || !entity.effectColor[3] || entity.remove_tick || entity.action === entity.ACTION.DIE) return false;
	const rank = mobRank.ranks.get(entity.job);
	if (rank === undefined ? mobRank.always < 4 : rank > mobRank.always) return false;
	const { display } = entity;
	if (display.load === display.TYPE.NONE) mobRank.ask?.(entity);
	return display.load === display.TYPE.COMPLETE;
}

export const badgeWidth = dpr => 19 * dpr;
export function drawBadge(ctx, rank, x, y, dpr) {
	const w = 15 * dpr, h = 14 * dpr, [back, text] = COLORS[rank];
	ctx.save();
	ctx.beginPath();
	if (ctx.roundRect) ctx.roundRect(x, y - dpr, w, h, 3 * dpr); else ctx.rect(x, y - dpr, w, h);
	ctx.fillStyle = back;
	ctx.fill();
	ctx.strokeStyle = '#000';
	ctx.lineWidth = dpr;
	ctx.stroke();
	ctx.fillStyle = text;
	ctx.font = `bold ${11 * dpr}px Arial`;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.fillText(LETTERS[rank], x + w / 2, y - dpr + h / 2 + dpr / 2);
	ctx.restore();
}
