/**
 * Contas da Cozinha (épico 81), sem tela: receitas, estoque, plano, técnicas e títulos. Mesma regra do cozinha.cpp; o servidor confere
 * tudo de novo no "make". Protocolo em third-party/midgard/files/src/map/midgard/cozinha.hpp; números em COZINHA-PROJECT.md.
 */
import { MAX_USES, planner, stockOf } from 'UI/Components/CraftKit/CraftKit.js';

export { MAX_USES };
/** Famílias da coluna da esquerda: [chave, nome, item do ícone]. "esp" recebe a receita criada sem família. */
export const FAMILIES = [
	['esp', 'Especiais', 0], ['str', 'Força', 12075], ['agi', 'Agilidade', 12090], ['vit', 'Vitalidade', 12085], ['int', 'Inteligência', 12080], ['dex', 'Destreza', 12095], ['luk', 'Sorte', 12100],
	['lanche', 'Lanches', 12646], ['mix', 'Pratos quentes', 12429], ['banq', 'Banquetes', 100080], ['chef', 'Obras do chef', 23604], ['caca', 'Pratos de caça', 59964], ['bebida', 'Bebidas', 59958], ['doce', 'Sobremesas', 59962],
];
export const familyOf = r => FAMILIES.some(f => f[0] === r.family) ? r.family : 'esp';
export const familyName = r => FAMILIES.find(f => f[0] === familyOf(r))[1];

const TITLES = ['Aprendiz de cozinha', 'Ajudante de cozinha', 'Cozinha de acampamento', 'Cozinha de taverna', 'Cozinha da guilda', 'Subchef', 'Chef', 'Chef da corte', 'Chef real', 'Grão-chef', 'Chef lendário'];
export const titleOf = lv => TITLES[Math.min(10, Math.floor(lv / 10))];
/** Uma técnica a cada 10 níveis: [nível, nome, o que faz]. */
export const TECS = [
	[10, 'Fogo controlado', 'Prato que queima devolve metade dos ingredientes.'],
	[20, 'Olho clínico', 'Capricho +3%.'],
	[30, 'Panela cheia', '10% de chance de sair uma unidade a mais.'],
	[40, 'Despensa organizada', '10% de chance de não gastar os ingredientes.'],
	[50, 'Paladar apurado', 'Capricho +5%.'],
	[60, 'Receita de família', 'EXP de Cozinha +15%.'],
	[70, 'Panela transbordando', 'A unidade a mais passa para 20%.'],
	[80, 'Nada se perde', 'Não gastar os ingredientes passa para 20%.'],
	[90, 'Mão de mestre', 'Capricho +7%.'],
	[100, 'Toque lendário', 'O capricho rende mais uma porção.'],
];
export const STARS = [10, 50, 150, 400, 1000];
export const starsOf = n => STARS.filter(s => n >= s).length;

/** Resposta do "list" → receitas por nome de campo. */
export const shape = raw => raw.r.map(([i, item, level, exp, chance, cap, mean, low, high, top, topMean, count, family, zeny, [day, used], own, mats]) =>
	({ i, item, level, exp, chance, cap, mean, low, high, top, topMean, count, stars: starsOf(count), family, zeny, day, used, own: !!own, mats, open: raw.lv >= level }));

/** Conta sobre um "list". kafra = a Kafra entra; chain = faz os intermediários. */
export function conta(raw, { kafra, chain }) {
	const recipes = shape(raw), byIndex = new Map(recipes.map(r => [r.i, r])), makers = new Map();
	for (const r of recipes) if (r.open && !r.zeny && !r.day && !makers.has(r.item)) makers.set(r.item, r);
	const stock = stockOf(raw, kafra), mats = (r, n) => r.mats.map(([id, q]) => [id, q * n]);
	const top = r => Math.min(r.day ? Math.max(0, r.day - r.used) : MAX_USES, r.zeny ? Math.floor(raw.zeny / r.zeny) : MAX_USES);
	const { plan, most } = planner({ have: stock.have, mats, maker: id => chain ? makers.get(id) : null, top });
	/** O que falta para n pratos, já abrindo os intermediários; `empty` = como se não houvesse nada guardado. */
	const missing = (r, n, empty) => planner({ have: empty ? () => 0 : stock.have, mats, maker: id => makers.get(id), top }).plan(r, n).lack;
	return { recipes, get: i => byIndex.get(i), ...stock, mats, plan, most, missing };
}

/**
 * Onde caçar: junta o que falta com os mapas que dão cada item. need = { item: qtd }; drops = Map(item -> [[mapa, por 100 abates ×1000]]).
 * -> [{ map, items: [item], kills }] do que resolve mais ingredientes para o que resolve menos; kills = abates para juntar todos eles ali.
 */
export function huntPlan(need, drops) {
	const maps = new Map();
	for (const [id, q] of Object.entries(need)) for (const [map, per] of drops.get(+id) || []) {
		if (per <= 0) continue;
		if (!maps.has(map)) maps.set(map, { map, items: [], kills: 0 });
		const m = maps.get(map);
		m.items.push(+id);
		m.kills = Math.max(m.kills, Math.ceil(q * 100000 / per));
	}
	return [...maps.values()].sort((a, b) => b.items.length - a.items.length || a.kills - b.kills);
}
