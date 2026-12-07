/**
 * Diagnóstico econômico do Observatório: regras puras, sem UI e sem efeito no jogo.
 * Só lê os últimos 7 dias e explica o que viu; nunca muda preço ou drop.
 * Testes: scripts/midgard/test-diag.mjs. Limites: servidor, módulo "diag"
 * (@midgard set diag <chave> <inteiro>); os padrões ficam em observatory.cpp.
 *
 * Entrada: { days: [{ gain, spent, cashIn, cashOut, min }], maps: [{ map, min, kills, gain }],
 *            money: [{ metric, kind, detail, qty, gain, spent }], cfg }
 * Saída: [{ id, title, status: 'alert' | 'ok' | 'unknown', value, limit, sample, advice }]
 */
const WORKSHOPS = ['AffixWorkshopController', 'SeloIndestrutivel', 'Affix Smith', 'Universal Enchanter', 'forge:refine', 'forge:grade', 'forge:enchant'];
const PASSIVE_CASH = ['CashPointRewards'];
const n = v => Math.round(v).toLocaleString('pt-BR');
const pct = (part, whole) => (whole > 0 ? Math.round(part / whole * 100) : 0);
const sum = (list, key) => list.reduce((s, r) => s + r[key], 0);

export function diagnose({ days, maps, money, cfg }) {
	const played = days.filter(d => d.min > 0), minutes = sum(days, 'min');
	const hunt = maps.filter(m => m.kills > 0), huntMin = sum(hunt, 'min');
	const enough = played.length >= cfg.min_days && minutes >= cfg.min_minutes;
	const base = `${played.length} dia(s) com jogo e ${n(minutes / 60)} h nos últimos 7 dias`;
	const need = `Precisa de ${cfg.min_days} dias com jogo e ${n(cfg.min_minutes / 60)} h.`;
	const out = [];
	const add = (id, title, ready, alert, value, limit, sample, advice, missing = need) =>
		out.push({ id, title, status: !ready ? 'unknown' : alert ? 'alert' : 'ok', value, limit, sample, advice: !ready ? missing : alert ? advice : '' });

	// Zeny entrando sem ter onde gastar: sobra grande na maioria dos dias.
	const gain = sum(days, 'gain'), net = gain - sum(days, 'spent');
	const positive = played.filter(d => d.gain > d.spent).length;
	add('inflation', 'Zeny acumulando', enough && gain > 0,
		pct(net, gain) >= cfg.inflation_pct && pct(positive, played.length) >= 70,
		`Sobrou ${pct(net, gain)}% do zeny ganho (${n(net)} de ${n(gain)}); saldo positivo em ${positive} de ${played.length} dias.`,
		`Alerta: sobra de ${cfg.inflation_pct}% ou mais, em pelo menos 70% dos dias.`, base,
		'O zeny entra mais rápido do que há motivo para gastar. Considere novos gastos úteis antes de aumentar ganhos.');

	// Um mapa só dominando o tempo de caça.
	const top = hunt.reduce((a, b) => (b.min > (a?.min || 0) ? b : a), null);
	add('farm', 'Caça concentrada em um mapa', enough && huntMin >= cfg.min_minutes / 2,
		pct(top?.min || 0, huntMin) >= cfg.farm_pct,
		top ? `${pct(top.min, huntMin)}% do tempo de caça em ${top.map}, entre ${hunt.length} mapa(s).` : 'Sem caça no período.',
		`Alerta: ${cfg.farm_pct}% ou mais em um mapa.`, `${n(huntMin / 60)} h de caça nos últimos 7 dias`,
		'Esse mapa pode render bem mais que os outros. Compare na aba Mapas antes de mexer em drops ou EXP.',
		`${need} E metade disso em mapas com abates.`);

	// Cash ganho só por tempo logado, bem acima do que é gasto.
	const cash = money.filter(m => m.metric === 'cash'), cashIn = sum(cash, 'gain'), cashOut = sum(cash, 'spent');
	const passive = sum(cash.filter(m => PASSIVE_CASH.includes(m.detail)), 'gain');
	add('cash', 'Cash passivo sobrando', enough && cashIn > 0,
		pct(passive, cashIn) >= 90 && cashIn * 100 >= Math.max(cashOut, 1) * cfg.cash_ratio,
		`${pct(passive, cashIn)}% do cash veio das recompensas automáticas; entrou ${n(cashIn)} e saiu ${n(cashOut)}.`,
		`Alerta: 90% ou mais automático e ganho de pelo menos ${cfg.cash_ratio}% do gasto.`, base,
		'O cash chega sem esforço e não está sendo usado. Considere reduzir a recompensa ou dar mais destino a ele.');

	// Oficina barata: quantos minutos de caça paga uma operação média.
	const shops = money.filter(m => m.metric === 'zeny' && WORKSHOPS.includes(m.detail) && m.spent > 0);
	const ops = sum(shops, 'qty'), avg = ops ? sum(shops, 'spent') / ops : 0;
	const perMin = huntMin ? sum(hunt, 'gain') / huntMin : 0, cost = perMin ? avg / perMin : 0;
	add('workshop', 'Oficinas baratas', enough && ops >= cfg.min_ops && perMin > 0,
		cost * 60 < cfg.workshop_seconds,
		ops && perMin ? `Uma operação custa em média ${n(avg)} zeny, o que se ganha em ${cost < 1 ? `${n(cost * 60)} s` : `${n(cost)} min`} de caça.` : 'Sem operações ou caça no período.',
		`Alerta: menos de ${cfg.workshop_seconds} s de caça por operação.`, `${n(ops)} operação(ões) nas oficinas; ${base}`,
		'O preço das oficinas quase não pesa. Se quiser que cada sorteio importe, aumente os preços.',
		`${need} E ${cfg.min_ops} operações nas oficinas.`);
	return out;
}
