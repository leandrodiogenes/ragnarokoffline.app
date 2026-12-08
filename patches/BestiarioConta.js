/** Contas do Bestiário, sem UI. Pontos iguais aos do servidor (POINTS em bestiary.cpp). */
export const RANKS = ['-', 'C', 'B', 'A', 'S'];
/** Bônus de cada marco de pontos. */
export const MARKS = ['HP máximo +1%', 'ATK e MATK +10', 'Todos os atributos +2', 'HP e SP máximos +3%', 'ATK e MATK +30', 'Todos os atributos +5'];
const POINTS = [0, 1, 3, 6, 10];
export const pointsOf = (rank, mvp) => POINTS[rank] * (mvp ? 3 : 1);
export const rankOf = (kills, steps) => steps.filter(n => kills >= n).length;
/**
 * Mapas por pontos a cada 100 abates: cada monstro pesa pela parte dele no mapa e pelo que falta para o próximo rank.
 * Fora: MVP e monstro com menos de 3 no mapa. maps: [{ map, warp, mobs: [[id, qtd]] }]; mobs: Map(id -> { rank, kills, next, level, mvp }).
 */
export function bestMaps(maps, mobs) {
	const out = [];
	for (const { map, warp, mobs: here } of maps) {
		const all = here.map(([id, qty]) => ({ mob: mobs.get(id), qty })).filter(x => x.mob), total = all.reduce((s, x) => s + x.qty, 0);
		const left = all.filter(x => !x.mob.mvp && x.mob.next && x.qty >= 3);
		if (total < 10 || !left.length) continue;
		const gain = x => (pointsOf(x.mob.rank + 1) - pointsOf(x.mob.rank)) / Math.max(10, x.mob.next - x.mob.kills) * x.qty / total * 100;
		out.push({ map, warp, mobs: left.sort((a, b) => gain(b) - gain(a)), score: left.reduce((s, x) => s + gain(x), 0), level: Math.max(...left.map(x => x.mob.level)) });
	}
	return out.sort((a, b) => b.score - a.score);
}
