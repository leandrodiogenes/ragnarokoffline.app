/**
 * Contas da Alquimia (épico 59), sem tela: receitas, estoque e plano. Mesma regra do alquimia.cpp (resolve, maker_of, most); o
 * servidor confere tudo de novo no "make". Protocolo em third-party/midgard/files/src/map/midgard/alquimia.hpp.
 */
import { MAX_USES, planner, stockOf } from 'UI/Components/CraftKit/CraftKit.js';

export { MAX_USES };
export const SKILL = { PHARMACY: 228, SPECIAL: 2497, BIONIC: 5336, CHANGE: 2494, COOK: 2495, BOMB: 2496 };
export const SKILL_NAME = { 228: 'Pharmacy', 2497: 'Special Pharmacy', 5336: 'Bionic Pharmacy', 2494: 'Change Material', 2495: 'Mix Cooking', 2496: 'Make Bomb' };
export const BOWL = 7134;
const HOMUN = new Set([7142, 100371]), THROW = new Set([970, 7135, 7136, 7137, 7138, 7139]);

/** Famílias da coluna da esquerda: [chave, nome, item do ícone, teste]. */
export const FAMILIES = [
	['esp', 'Especiais', 0, r => r.own && !r.family],
	// próprias (#1345): a família vem do servidor
	['cura', 'Poções de cura', 59832, null], ['gema', 'Gemas', 717, null], ['revest', 'Revestimentos', 59840, null], ['buff', 'Poções de buff', 59965, null], ['obra', 'Grande obra', 59843, null], ['forja', 'Para o Ferreiro', 59861, null], ['dungeon', 'Para as dungeons', 59880, null],
	['pot', 'Poções', 501, r => r.skill === SKILL.PHARMACY && r.book === 7144 && !HOMUN.has(r.item)],
	['cond', 'Slim Potions', 545, r => r.skill === SKILL.PHARMACY && r.book === 7133],
	['thr', 'Arremesso', 7135, r => r.skill === SKILL.PHARMACY && THROW.has(r.item)],
	['res', 'Resistência', 12118, r => r.skill === SKILL.PHARMACY && r.book === 7434],
	['tw', 'Twilight (kits)', 504, null],
	['sp', 'Special Pharmacy', 12422, r => r.skill === SKILL.SPECIAL],
	['bio', 'Bionic Pharmacy', 1000276, r => r.skill === SKILL.BIONIC],
	['cook', 'Mix Cooking', 12429, r => r.skill === SKILL.COOK],
	['bomb', 'Bombas', 13260, r => r.skill === SKILL.BOMB],
	['chg', 'Change Material', 1010, r => r.skill === SKILL.CHANGE],
	['hom', 'Homúnculo', 7142, r => HOMUN.has(r.item)],
];
/** Receita criada ou mudada pelo admin pode ir para outra família (#1189). */
export const inFamily = (f, r) => r.family ? f[0] === r.family : !!f[3]?.(r) && (!r.own || f[0] === 'esp');
/** O que o Twilight Pharmacy I, II e III fazem: [nome, [[item, usos]]]. */
export const KITS = [['Twilight I', [[504, 200]]], ['Twilight II', [[547, 200]]], ['Twilight III', [[970, 100], [7136, 50], [7135, 50]]]];

/** Aba "Próprias" (em cadeia, com nível, e as criadas pelo GM) ou "Do jogo". */
export const isOwn = r => r.nova || r.own;

const TITLES = ['Aprendiz de alquimia', 'Ajudante de laboratório', 'Boticário', 'Destilador', 'Alquimista de guilda', 'Perfumista da corte', 'Mestre dos frascos', 'Alquimista real', 'Transmutador', 'Grão-alquimista', 'Mestre da Grande Obra'];
export const titleOf = lv => TITLES[Math.min(10, Math.floor(lv / 10))];
/** Uma técnica a cada 10 níveis, nas receitas próprias: [nível, nome, o que faz]. A mesma conta do s_tec no alquimia.cpp. */
export const TECS = [
	[10, 'Dose extra', 'Poções de cura rendem 2 a mais por vez.'],
	[20, 'Destilação dupla', '10% de chance de a receita render em dobro (menos as gemas).'],
	[30, 'Reagente poupado', '10% de chance de não gastar o reagente raro.'],
	[40, 'Vidro temperado', '+10% de chance de dar certo.'],
	[50, 'Caldeirão grande', 'Poções de cura rendem em dobro.'],
	[60, 'Caderno de fórmulas', 'EXP de Alquimia +15%.'],
	[70, 'Destilação refinada', 'Render em dobro passa para 20%.'],
	[80, 'Conta-gotas', 'Não gastar o reagente raro passa para 25%.'],
	[90, 'Nada se perde', '10% de chance de não gastar material nenhum.'],
	[100, 'Grande obra', "Abre a Philosopher's Stone, e render em dobro passa para 30%."],
];
export const STARS = [10, 30, 75, 150, 300];
export const starsOf = n => STARS.filter(s => n >= s).length;

/** Resposta do "list" → receitas por nome de campo. exp = por unidade, fazer + usar; lot = unidades que valem uma receita. */
export const shape = raw => raw.r.map(([i, item, skill, need, open, chance, mean, low, high, book, bookOk, mats, x]) =>
	({ i, item, skill, need, known: !!open, low, high, chance, mean, book, mats, own: !!x?.o, family: x?.f || '', zeny: x?.z || 0, level: x?.l || 0, day: x?.d?.[0] || 0, used: x?.d?.[1] || 0,
		nova: !!x?.v, alq: x?.n || 0, exp: (x?.x?.[0] || 0) / 100, count: x?.x?.[1] || 0, stars: x?.v ? starsOf(x.x[1]) : 0, pend: x?.x?.[2] || 0, room: x?.x?.[3] || 0, lot: x?.x?.[5] || 1,
		open: !!open && !!bookOk && (raw.lv ?? 999) >= (x?.l || 0) && (raw.al?.lv ?? 1) >= (x?.n || 0) }));

/** Conta sobre um "list". kafra = a Kafra entra; chain = faz os intermediários; bowl = % da Medicine Bowl. */
export function conta(raw, { kafra, chain }) {
	const recipes = shape(raw), byIndex = new Map(recipes.map(r => [r.i, r])), makers = new Map(), bowl = raw.cfg.tigela;
	for (const r of recipes) if (r.skill !== SKILL.CHANGE && r.open && !r.zeny && !r.day && !makers.has(r.item)) makers.set(r.item, r);
	const stock = stockOf(raw, kafra), { bag, pages, stored, have } = stock;
	const mats = (r, n) => {
		const out = r.mats.map(([id, q]) => [id, q * n]);
		if (!r.own && !r.nova && r.skill === SKILL.PHARMACY && bowl > 0 && bowl < 100) out.push([BOWL, Math.ceil(n * bowl / 100)]);   // 100%: já vem nos materiais
		return out;
	};
	const top = r => Math.min(r.day ? Math.max(0, r.day - r.used) : MAX_USES, r.zeny ? Math.floor(raw.zeny / r.zeny) : MAX_USES);
	const { plan, most } = planner({ have, mats, maker: id => chain ? makers.get(id) : null, top });
	/** O que falta para n vezes, já abrindo os intermediários; `empty` = como se não houvesse nada guardado. */
	const missing = (r, n, empty) => planner({ have: empty ? () => 0 : have, mats, maker: id => makers.get(id), top }).plan(r, n).lack;
	/** Em que receitas próprias este item entra: a cadeia que o jogador sobe. */
	const feeds = id => recipes.filter(r => r.nova && r.mats.some(m => m[0] === id)).sort((a, b) => a.alq - b.alq);
	return { recipes, missing, feeds, get: i => byIndex.get(i), byItem: id => makers.get(id) || recipes.find(r => r.item === id && r.skill !== SKILL.CHANGE), bag, pages, stored, have, mats, plan, most };
}
