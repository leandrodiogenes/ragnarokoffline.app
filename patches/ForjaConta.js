/** Contas da Forja para a prévia do painel. Mesma fórmula do servidor (forge.cpp, next_step). */
export const LEVELS = 20, SHADOW = 7;
export function step(cfg, tier, target, zeny = 0) {
	const pct = cfg[`tier_${tier}`], base = cfg[`base_${target}`];
	return {
		chance: base >= 100 ? 1000 : Math.min(1000, Math.floor(base * pct / 10)),
		inc: Math.floor(cfg[`inc_${target}`] * pct / 10),
		dust: Math.floor((cfg[`dust_${target}`] * cfg[`tdust_${tier}`] + 99) / 100),
		ore: cfg[`ore_${target}`] * cfg[`tore_${tier}`],
		zeny: Math.floor(zeny * cfg[`tzeny_${tier}`] / 100)
	};
}
/** Bônus de grade do equipamento comum, por tipo de peça (mesma ordem do forge.cpp): [nome, texto de a, texto de b]. */
export const PIECES = [null,
	['Arma física', n => `ATK +${n}%`, n => `HIT +${n}`],
	['Arma mágica', n => `MATK +${n}%`, n => `conjuração variável -${n}%`],
	['Armadura', n => `HP máximo +${n}%`, n => `DEF +${n}`],
	['Escudo', n => `dano físico e mágico recebido -${n}%`],
	['Capa', n => `dano recebido de todos os elementos -${n}%`, n => `FLEE +${n}`],
	['Botas', n => `HP e SP máximos +${n}%`],
	['Capacete', n => `todos os atributos +${n}`]
];
export function bonusText(kind, values) {
	const text = PIECES[kind].slice(1).map((f, i) => values[i] ? f(values[i]) : '').filter(Boolean).join(', ');
	return text ? text[0].toUpperCase() + text.slice(1) : 'Sem bônus';
}
/** Encantamentos, na ordem do ENCHANTS em forge.cpp: [nome, itens do nível 1 ao 4, texto de cada nível]. */
const each = (values, f) => values.map(f), stat = (name, id) => [name, [id, id + 1, id + 2, id + 4], each([2, 3, 4, 6], n => `${name} +${n}`)];
export const ENCHANTS = [
	['Dano físico', [4766, 4767, 4894, 4895], each([2, 3, 4, 5], n => `Dano físico +${n}%`)],
	['Dano à distância', [4832, 4833, 4834, 4835], each([2, 4, 6, 8], n => `Dano à distância +${n}%`)],
	['Dano crítico', [4863, 4864, 4865, 4866], each([1, 2, 3, 4], n => `Dano crítico +${2 + 2 * n}%, CRIT +${n}`)],
	['Velocidade de ataque', [4869, 4872, 4873, 4881], each([4, 6, 8, 10], n => `Velocidade de ataque +${n}%`)],
	['MATK', [4896, 4897, 4898, 4899], each([2, 3, 4, 5], n => `MATK +${n}%`)],
	['Conjuração', [4815, 4814, 4813, 4812], each([1, 2, 3, 4], n => `MATK +${3 + 3 * n}, conjuração variável -${2 + 2 * n}%`)],
	['HP máximo', [4862, 4867, 4868, 4900], each([2, 3, 4, 5], n => `HP máximo +${n}%`)],
	['DEF', [4792, 4793, 4794, 4893], each([6, 9, 12, 15], n => `DEF +${n}`)],
	['MDEF', [4787, 4788, 4789, 4790], each([4, 6, 8, 10], n => `MDEF +${n}`)],
	stat('STR', 4701), stat('AGI', 4731), stat('VIT', 4741), stat('INT', 4711), stat('DEX', 4721), stat('LUK', 4751)
];
/** Texto do efeito de um item de encantamento da Forja, ou ''. */
export function enchantText(id) {
	for (const [, ids, texts] of ENCHANTS) if (ids.includes(id)) return texts[ids.indexOf(id)];
	return '';
}
/** Tentativas em média e no máximo. Sem garantia possível (incremento 0): Infinity. */
export function tries(chance, inc) {
	if (chance >= 1000) return { mean: 1, max: 1 };
	if (inc <= 0) return { mean: chance > 0 ? 1000 / chance : Infinity, max: Infinity };
	let left = 1, mean = 0, max = 0;
	for (let c = chance; ; c = Math.min(1000, c + inc)) {
		mean += left; max++;
		if (c >= 1000) return { mean, max };
		left *= 1 - c / 1000;
	}
}
/** Soma de subir de `from` até `to`: tentativas, máximo, dust, minério e zeny, em média. */
export function climb(cfg, tier, from, to, native = []) {
	const out = { mean: 0, max: 0, dust: 0, ore: 0, zeny: 0 };
	for (let n = from + 1; n <= to; n++) {
		const s = step(cfg, tier, n, native[n - 1] || 0), t = tries(s.chance, s.inc);
		out.mean += t.mean; out.max += t.max;
		for (const k of ['dust', 'ore', 'zeny']) out[k] += s[k] ? s[k] * t.mean : 0;
	}
	return out;
}
