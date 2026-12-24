/**
 * Contas da Alquimia (épico 59), sem tela: receitas, estoque e plano. Mesma regra do alquimia.cpp (resolve, maker_of, most); o
 * servidor confere tudo de novo no "make". Protocolo em third-party/midgard/files/src/map/midgard/alquimia.hpp.
 */
export const SKILL = { PHARMACY: 228, SPECIAL: 2497, BIONIC: 5336, CHANGE: 2494, COOK: 2495, BOMB: 2496 };
export const SKILL_NAME = { 228: 'Pharmacy', 2497: 'Special Pharmacy', 5336: 'Bionic Pharmacy', 2494: 'Change Material', 2495: 'Mix Cooking', 2496: 'Make Bomb' };
export const BOWL = 7134, MAX_USES = 30000;
const DEPTH = 4, HOMUN = new Set([7142, 100371]), THROW = new Set([970, 7135, 7136, 7137, 7138, 7139]);

/** Famílias da coluna da esquerda: [chave, nome, item do ícone, teste]. */
export const FAMILIES = [
	['esp', 'Especiais', 0, r => r.own && !r.family],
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

/** Resposta do "list" → receitas por nome de campo. */
export const shape = raw => raw.r.map(([i, item, skill, need, open, chance, mean, low, high, book, bookOk, mats, x]) =>
	({ i, item, skill, need, known: !!open, low, high, chance, mean, book, mats, own: !!x?.o, family: x?.f || '', zeny: x?.z || 0, level: x?.l || 0, day: x?.d?.[0] || 0, used: x?.d?.[1] || 0,
		open: !!open && !!bookOk && (raw.lv ?? 999) >= (x?.l || 0) }));

/** Conta sobre um "list". kafra = a Kafra entra; chain = faz os intermediários; bowl = % da Medicine Bowl. */
export function conta(raw, { kafra, chain }) {
	const recipes = shape(raw), byIndex = new Map(recipes.map(r => [r.i, r])), makers = new Map(), bowl = raw.cfg.tigela;
	for (const r of recipes) if (r.skill !== SKILL.CHANGE && r.open && !r.zeny && !r.day && !makers.has(r.item)) makers.set(r.item, r);
	const bag = id => raw.bag[id] || 0, pages = id => (kafra && raw.kafra[id]) || [], stored = id => pages(id).reduce((n, [, q]) => n + q, 0), have = id => bag(id) + stored(id);
	const mats = (r, n) => {
		const out = r.mats.map(([id, q]) => [id, q * n]);
		if (!r.own && r.skill === SKILL.PHARMACY && bowl > 0 && bowl < 100) out.push([BOWL, Math.ceil(n * bowl / 100)]);   // 100%: já vem nos materiais
		return out;
	};
	/** left = estoque já comprometido (fila); muda no lugar. */
	const plan = (r, n, left = {}) => {
		const use = {}, lack = {}, steps = [];
		const go = (r, n, path) => {
			for (const [id, q] of mats(r, n)) {
				left[id] ??= have(id);
				const take = Math.min(left[id], q);
				left[id] -= take;
				if (take) use[id] = (use[id] || 0) + take;
				if (take === q) continue;
				const sub = chain && path.length <= DEPTH ? makers.get(id) : null;
				if (sub?.mean > 0 && !path.includes(sub.i)) go(sub, Math.ceil((q - take) * 100 / sub.mean), [...path, sub.i]);
				else lack[id] = (lack[id] || 0) + q - take;
			}
			steps.push([r, n]);
		};
		go(r, n, [r.i]);
		return { use, lack, steps };
	};
	const short = p => { for (const _ in p.lack) return true; return false; };
	const known = new Map();
	const most = (r, left = null) => {
		if (!left && known.has(r.i)) return known.get(r.i);
		let low = 0, high = Math.min(MAX_USES, r.day ? Math.max(0, r.day - r.used) : MAX_USES, r.zeny ? Math.floor(raw.zeny / r.zeny) : MAX_USES);
		if (short(plan(r, 1, { ...left }))) high = 0;   // a maioria da lista: não procura
		while (low < high) { const mid = (low + high + 1) >> 1; if (short(plan(r, mid, { ...left }))) high = mid - 1; else low = mid; }
		if (!left) known.set(r.i, low);
		return low;
	};
	return { recipes, get: i => byIndex.get(i), byItem: id => makers.get(id) || recipes.find(r => r.item === id && r.skill !== SKILL.CHANGE), bag, pages, stored, have, mats, plan, most };
}
