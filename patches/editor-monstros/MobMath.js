/**
 * MobMath — contas da aba Atributos do Editor de monstros (#1047, DEC-42). Sem imports: roda no Node.
 *
 * Fórmulas do rAthena renewal (battle.cpp e status.cpp), as mesmas do servidor. São a conta do golpe comum, sem elemento, raça, tamanho nem
 * redução de equipamento e carta: por isso a janela mostra "cerca de".
 *   eu = [nível, HP, def, def2, mdef, mdef2, res, mres, HIT, FLEE] de quem abriu a janela
 *   par = [id, nível, tipo, HP, dano que recebe, ataque, ataque mágico, def, mdef, res, mres, EXP, EXP de classe] de cada monstro do jogo
 */
export const HP_MAX = 2e9, ATK_MAX = 2e6, MATK_MAX = 45000, DEX_MAX = 5000;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Quanto do dano passa pela defesa (0 a 1). */
export const passDef = def => (4000 + def) / (4000 + 10 * def);
export const passMdef = mdef => (1000 + mdef) / (1000 + 10 * mdef);
export const passRes = res => 1 - 0.8 * res / (res + 400);
/** HP que você precisa tirar de verdade: 10% de "dano que recebe" = 10 vezes o HP da barra. */
export const realHp = v => v.hp * 100 / Math.max(1, v.dt);
/** Parte do seu dano físico que sobra depois de tudo que o monstro tem. */
export const passPhys = v => passDef(v.df) * passRes(v.rs) * v.dt / 100;

export const hitOf = v => v.lv + v.de + 150;
export const fleeOf = v => v.lv + v.ag + 100;
/** % dos golpes comuns dele que acertam você, e dos seus que acertam ele: precisão − esquiva. Os 80 pontos de base são só do pre-renewal (battle.cpp, is_attack_hitting). */
export const hitsMe = (v, eu) => clamp(hitOf(v) - eu[9], 5, 100);
export const hitsIt = (v, eu) => clamp(eu[8] - fleeOf(v), 5, 100);
/** Dano médio de um golpe comum (o nível e a Str dele somam no ataque) e de uma magia de 100%, em você. */
export const blow = (v, eu) => Math.max(1, ((v.at + v.lv + v.st) * passDef(eu[2]) - eu[3]) * passRes(eu[6]));
export const spell = (v, eu) => Math.max(1, ((v.in + v.lv + v.ma) * passMdef(eu[4]) - eu[5]) * passRes(eu[7]));

// ---------------------------------------------------------------- ajustes: devolvem só as chaves que mudam
/** Durar `secs` contra `dps` de dano. O HP da barra vai até 2 bilhões; daí para cima, diminui o dano que ele recebe. */
export function lastFor(v, secs, dps) {
	const need = Math.max(1, secs * dps);
	let dt = v.dt <= 100 ? v.dt : 100;
	if (need * dt / 100 > HP_MAX) dt = Math.max(1, Math.floor(HP_MAX * 100 / need));
	return { hp: Math.round(clamp(need * dt / 100, 1, HP_MAX)), dt };
}
/** O golpe comum e a magia de 100% tiram `pct`% do seu HP. */
export function hurt(v, pct, eu) {
	const want = eu[1] * pct / 100;
	const at = (want / passRes(eu[6]) + eu[3]) / passDef(eu[2]) - v.lv - v.st, ma = (want / passRes(eu[7]) + eu[5]) / passMdef(eu[4]) - v.in - v.lv;
	return { at: Math.round(clamp(at, 1, ATK_MAX)), ma: Math.round(clamp(ma, 1, MATK_MAX)) };
}
/** Acertar `pct`% dos golpes em você: sobe ou desce a Dex. */
export const aim = (v, pct, eu) => ({ de: Math.round(clamp(pct + eu[9] - v.lv - 150, 1, DEX_MAX)) });

// ---------------------------------------------------------------- como o jogo faz
const COL = { at: 5, ma: 6, df: 7, md: 8, xb: 11, xj: 12 };
const hpOf = p => p[3] * 100 / Math.max(1, p[4]);
/** Reta de log(valor) por log(HP real): [expoente, constante]. */
function slope(list, col) {
	let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
	for (const p of list) {
		if (!(p[col] > 0) || !(p[3] > 0)) continue;
		const x = Math.log(hpOf(p)), y = Math.log(p[col]);
		n++; sx += x; sy += y; sxx += x * x; sxy += x * y;
	}
	const k = n > 2 && n * sxx - sx * sx > 0 ? (n * sxy - sx * sy) / (n * sxx - sx * sx) : 0;
	return [k, n ? (sy - k * sx) / n : 0];
}
/** Quanto cada atributo sobe quando o HP sobe `times` vezes, medido nos monstros comuns do jogo (os MVPs não têm uma regra clara). */
export function growth(pares, times) {
	const list = pares.filter(p => p[2] === 0), out = {};
	for (const [k, col] of Object.entries(COL)) out[k] = times ** slope(list, col)[0];
	return out;
}
/** Subir (ou descer) tudo junto na proporção do jogo. */
export function scaleAll(v, times, pares) {
	const g = growth(pares, times), hp = lastFor(v, realHp(v) * times, 1);
	return { ...hp, at: Math.round(clamp(v.at * g.at, 1, ATK_MAX)), ma: Math.round(clamp(v.ma * g.ma, 0, MATK_MAX)), df: Math.round(clamp(v.df * g.df, 0, 30000)), md: Math.round(clamp(v.md * g.md, 0, 30000)),
		xb: Math.round(v.xb * g.xb), xj: Math.round(v.xj * g.xj) };
}
/** EXP que o jogo costuma dar por um HP desse tamanho, no mesmo tipo de monstro. */
export function fairExp(v, type, pares) {
	const list = pares.filter(p => p[2] === type), at = col => { const [k, c] = slope(list, col); return Math.round(Math.exp(c + k * Math.log(realHp(v)))); };
	return { xb: at(COL.xb), xj: at(COL.xj) };
}
/** Monstros do mesmo tipo perto do nível: abre a faixa até ter pelo menos 8. */
export function near(pares, lv, type) {
	const list = pares.filter(p => p[2] === type);
	for (let w = 5; ; w += 5) {
		const hit = list.filter(p => Math.abs(p[1] - lv) <= w);
		if (hit.length >= 8 || w >= 275) return hit;
	}
}
export const quant = (sorted, p) => sorted[clamp(Math.round(p * (sorted.length - 1)), 0, sorted.length - 1)];
/** Valores ordenados de uma chave entre os parecidos ('hp' = HP real). */
export const valuesOf = (list, key) => list.map(p => (key === 'hp' ? hpOf(p) : p[COL[key]])).filter(x => x > 0).sort((a, b) => a - b);
/** Tudo típico do nível que está na ficha. */
export function typical(v, type, pares) {
	const list = near(pares, v.lv, type), med = k => { const s = valuesOf(list, k); return s.length ? Math.round(quant(s, 0.5)) : v[k]; };
	return { dt: 100, hp: Math.min(HP_MAX, med('hp')), at: med('at'), ma: med('ma'), df: med('df'), md: med('md'), xb: med('xb'), xj: med('xj') };
}
/** Quanto `exp` vale para quem está no nível `lv` da tabela (EXP que cada nível pede, a partir do 1). null = nível máximo.
 *  { pct: % do nível, kills: abates para subir, to: nível em que fica depois de um abate só (`multi`: o servidor deixa subir vários) } */
export function expAt(exp, table, lv, multi) {
	const next = table?.[lv - 1];
	if (!(next > 0)) return null;
	let to = lv, left = exp;
	while (left >= table[to - 1] && (multi || to === lv)) left -= table[to++ - 1];
	return { pct: exp / next * 100, kills: exp > 0 ? Math.ceil(next / exp) : Infinity, to };
}
