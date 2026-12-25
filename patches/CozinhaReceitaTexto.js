/** Receita da Cozinha vista pelo admin, sem tela: texto do servidor (recset em cozinha.hpp) <-> objeto, conferência e diferença entre versões. */
export const blank = () => ({ id: null, own: true, on: 0, item: 0, top: 0, level: 1, exp: 100, chance: 750, lo: 1, hi: 1, zeny: 0, day: 0, family: '', mats: [] });
const KEYS = { on: 'on', i: 'item', n: 'level', e: 'exp', lo: 'lo', hi: 'hi', t: 'top', p: 'chance', z: 'zeny', d: 'day' };

/** Põe o texto por cima de `rec` (muda no lugar). */
export function read(text, rec) {
	for (const part of String(text).split(';')) {
		const cut = part.indexOf('='), k = part.slice(0, cut), v = part.slice(cut + 1);
		if (k === 'm') rec.mats = v ? v.split(',').map(m => m.split('.').map(Number)) : [];
		else if (k === 'f') rec.family = v;
		else if (KEYS[k]) rec[KEYS[k]] = Number(v);
	}
	return rec;
}
export const write = r => [...Object.entries(KEYS).map(([k, name]) => `${k}=${Number(r[name]) || 0}`), `f=${r.family}`, `m=${r.mats.map(m => m.join('.')).join(',')}`].join(';');

const BUY = 2 * 0.76, SELL = 1.24;   // preço de compra é o dobro do de venda; pior caso com Discount e Overcharge 10
/** [['ok' | 'warn' | 'bad', texto]]. `others` = as outras receitas ligadas. */
export function checks(r, { nameOf, sellOf, created, stacks, others }) {
	const out = [], fmt = n => Math.round(n).toLocaleString('pt-BR');
	if (!r.item) out.push(['bad', 'Escolha o prato que a receita faz.']);
	if (!r.mats.length) out.push(['bad', 'Ponha pelo menos um ingrediente.']);
	if (r.hi < r.lo) out.push(['bad', 'A quantidade máxima é menor que a mínima.']);
	if (r.top && r.top === r.item) out.push(['bad', 'O prato caprichado é igual ao comum. Tire-o para sair em dobro.']);
	if (r.mats.some(m => m[0] === r.item || (r.top && m[0] === r.top))) out.push(['bad', 'O prato está na lista de ingredientes.']);
	for (const id of new Set([r.item, r.top, ...r.mats.map(m => m[0])])) if (id && !stacks(id)) out.push(['bad', `${nameOf(id)} não empilha: não serve.`]);
	if (out.length) return out;
	const spend = r.mats.reduce((sum, [id, n]) => sum + sellOf(id) * BUY * n, 0) + r.zeny;
	// nível 100: 55% de capricho no máximo, 20% de unidade a mais e 20% de não gastar
	const get = (r.lo + r.hi) / 2 * 1.2 / 0.8 * (0.45 * sellOf(r.item) + 0.55 * (r.top ? sellOf(r.top) : 2 * sellOf(r.item))) * SELL;
	out.push(get > spend ? ['warn', `Se todos os ingredientes forem vendidos em NPC, dá lucro sem fim: comprar custa ${fmt(spend)} z e o prato rende até ${fmt(get)} z. Ponha um que só caia de monstro.`] : ['ok', 'Não dá lucro comprando e vendendo no NPC.']);
	const feeds = new Set(others.filter(o => o.mats.some(m => m[0] === r.item)).map(o => o.item));
	if (r.mats.some(m => feeds.has(m[0]))) out.push(['warn', 'Dá volta com outra receita: uma faz o ingrediente da outra.']);
	const twin = others.find(o => o.item === r.item);
	if (twin) out.push(['warn', `Já existe outra receita deste prato, no nível ${twin.level}. As duas vão aparecer.`]);
	const late = r.mats.map(m => others.find(o => o.item === m[0])).find(o => o && o.level > r.level);
	if (late) out.push(['warn', `${nameOf(late.item)} só se aprende no nível ${late.level}, depois deste prato.`]);
	if (r.own && created(r.item) && !r.day) out.push(['ok', 'Prato criado, sem limite por dia.']);
	out.push(['ok', r.top ? `O capricho faz sair ${nameOf(r.top)}.` : 'O capricho faz sair em dobro.']);
	return out;
}
/** O que mudou de `old` para `now` (null = excluída / como veio pronta). */
export function diff(now, old, nameOf) {
	if (!now) return 'Excluída ou de volta à original';
	if (!old) return 'Primeira versão, ou criada de novo';
	const out = [], say = (k, name, f = String) => { if (now[k] !== old[k]) out.push(`${name}: ${f(old[k])} → ${f(now[k])}`); };
	say('on', 'No jogo', v => (v ? 'sim' : 'não')); say('item', 'Prato', nameOf); say('top', 'Caprichado', v => (v ? nameOf(v) : 'em dobro')); say('level', 'Nível'); say('exp', 'EXP', v => `${v}%`);
	say('chance', 'Dá certo em', v => `${String(v / 10).replace('.', ',')}%`); say('lo', 'Mínimo'); say('hi', 'Máximo'); say('zeny', 'Zeny'); say('day', 'Limite por dia'); say('family', 'Família', v => v || 'Especiais');
	const a = new Map(old.mats), b = new Map(now.mats);
	for (const [id, n] of b) if (a.get(id) !== n) out.push(a.has(id) ? `${nameOf(id)}: ${a.get(id)} → ${n}` : `+ ${n}× ${nameOf(id)}`);
	for (const id of a.keys()) if (!b.has(id)) out.push(`− ${nameOf(id)}`);
	return out.join(' · ') || 'Nada mudou';
}
