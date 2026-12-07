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
