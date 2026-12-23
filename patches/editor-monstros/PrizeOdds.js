/**
 * PrizeOdds — chance de cada prêmio de MVP sair numa morte (#1081). Sem imports: roda no Node (conferência com o sorteio do servidor).
 *
 * O servidor (mobedit_mvp_roll) faz `draws` sorteios por morte. Em cada um, os prêmios que ainda não saíram entram em ordem embaralhada e
 * leva o primeiro que acertar a própria chance; quem saiu não entra nos seguintes.
 *
 *   prizeOdds([1, 1, 0.25], 1) → [0.4375, 0.4375, 0.125]     // chances de 0 a 1, na mesma ordem da entrada
 */
/** Chance de cada um dos `list` (índices) ser o primeiro a acertar. Ordem ao acaso = um instante uniforme t para cada; o i ganha se acerta e
 *  nenhum dos que vieram antes dele acertou: r_i · ∫₀¹ ∏(1 − t·r_j) dt, um polinômio em t. */
function firstWin(rates, list) {
	return list.map(i => {
		let poly = [1];
		for (const j of list) {
			if (j === i) continue;
			const next = [...poly, 0];
			for (let k = 0; k < poly.length; k++) next[k + 1] -= poly[k] * rates[j];
			poly = next;
		}
		return rates[i] * poly.reduce((sum, c, k) => sum + c / (k + 1), 0);
	});
}
const EXACT = 3000;   // combinações de prêmios já entregues; acima disto (muitos prêmios e muitos sorteios) a conta exata pesa: simula
function combos(n, draws) {
	let sum = 0, c = 1;
	for (let k = 0; k < Math.min(draws, n); k++) { sum += c; c = c * (n - k) / (k + 1); }
	return sum;
}
export function prizeOdds(rates, draws = 1) {
	const n = rates.length, out = new Array(n).fill(0);
	if (combos(n, draws) > EXACT) return simulate(rates, draws);
	let states = new Map([[0, 1]]);   // quem já saiu (bits) → chance de estar assim
	for (let d = 0; d < draws && states.size; d++) {
		const next = new Map();
		for (const [mask, p] of states) {
			const left = rates.map((_, i) => i).filter(i => !(mask >> i & 1));
			if (!left.length) continue;
			let none = p;
			firstWin(rates, left).forEach((w, k) => {
				if (w <= 0) return;
				const i = left[k];
				out[i] += p * w;
				none -= p * w;
				next.set(mask | 1 << i, (next.get(mask | 1 << i) || 0) + p * w);
			});
			if (none > 1e-12) next.set(mask, (next.get(mask) || 0) + none);
		}
		states = next;
	}
	return out;
}
function simulate(rates, draws, rounds = 6000) {
	let seed = 12345;
	const rnd = () => {   // mulberry32: semente fixa, o número mostrado não treme a cada redesenho
		let t = seed = seed + 0x6d2b79f5 | 0;
		t = Math.imul(t ^ t >>> 15, t | 1);
		t ^= t + Math.imul(t ^ t >>> 7, t | 61);
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
	const out = new Array(rates.length).fill(0);
	for (let k = 0; k < rounds; k++) {
		let left = rates.map((_, i) => i);
		for (let d = 0; d < draws && left.length; d++) {
			for (let i = left.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [left[i], left[j]] = [left[j], left[i]]; }
			const hit = left.find(i => rnd() < rates[i]);
			if (hit === undefined) continue;
			out[hit]++;
			left = left.filter(i => i !== hit);
		}
	}
	return out.map(x => x / rounds);
}
