/** Receita do admin (#1189), sem tela: texto do servidor (recset em alquimia.hpp) <-> objeto, conferência, custo e diferença entre versões. */
export const blank = () => ({ id: null, own: true, on: 0, item: 0, skill: 0, book: 0, mode: 'fix', chance: 1000, adj: 0, lo: 1, hi: 1, zeny: 0, level: 0, day: 0, alq: 0, exp: 0, family: '', mats: [] });
const KEYS = { on: 'on', i: 'item', lo: 'lo', hi: 'hi', p: 'chance', a: 'adj', z: 'zeny', l: 'level', d: 'day', n: 'alq', e: 'exp' };

/** Põe o texto por cima de `rec` (muda no lugar). */
export function read(text, rec) {
	for (const part of String(text).split(';')) {
		const cut = part.indexOf('='), k = part.slice(0, cut), v = part.slice(cut + 1);
		if (k === 'm') rec.mats = v ? v.split(',').map(m => m.split('.').map(Number)) : [];
		else if (k === 'c') rec.mode = v;   // própria (#1345): sempre 'fix', com a chance no nível dela
		else if (k === 'f') rec.family = v;
		else if (KEYS[k] && !(k === 'i' && !rec.own)) rec[KEYS[k]] = Number(v);
	}
	return rec;
}
export function write(r) {
	const out = [`on=${r.on ? 1 : 0}`];
	if (r.own) out.push(`i=${r.item}`);
	out.push(`c=${r.mode}`);
	if (r.mode === 'fix') out.push(`p=${r.chance}`);
	if (r.mode === 'skill') out.push(`a=${r.adj}`);
	if (r.mode !== 'jogo') out.push(`lo=${r.lo}`, `hi=${r.hi}`);
	out.push(`z=${r.zeny}`, `l=${r.level}`, `d=${r.day}`);
	if (r.own || r.nova) out.push(`n=${r.alq}`, `e=${r.exp}`);
	if (r.family) out.push(`f=${r.family}`);
	out.push(`m=${r.mats.map(m => m.join('.')).join(',')}`);
	return out.join(';');
}
/** Custo por vez e por unidade, pelo preço de venda ao NPC. each = null quando a chance é da skill (depende do personagem). */
export function money(r, sellOf) {
	const cost = r.mats.reduce((sum, [id, n]) => sum + sellOf(id) * n, 0) + r.zeny;
	return { cost, each: r.mode === 'fix' ? cost / ((r.lo + r.hi) / 2 * r.chance / 1000) : null };
}
const BUY = 2 * 0.76, SELL = 1.24;   // preço de compra é o dobro do de venda; pior caso com Discount e Overcharge 10
/** [['ok' | 'warn' | 'bad', texto]]. */
export function checks(r, { nameOf, sellOf, created, stacks, own, game, skillName }) {
	const out = [], fmt = n => Math.round(n).toLocaleString('pt-BR'), native = r.mode === 'jogo';
	if (!r.item) out.push(['bad', 'Escolha o item que a receita produz.']);
	if (!r.mats.length) out.push(['bad', 'Ponha pelo menos um material.']);
	if (r.mats.some(m => m[0] === r.item)) out.push(['bad', 'O produto está na lista de materiais.']);
	if (!native && r.hi < r.lo) out.push(['bad', 'A quantidade máxima é menor que a mínima.']);
	for (const [id] of r.mats) if (!stacks(id)) out.push(['bad', `${nameOf(id)} não empilha: não serve de material.`]);
	if (r.item && r.mats.length && !native) {
		const spend = r.mats.reduce((sum, [id, n]) => sum + sellOf(id) * BUY * n, 0) + r.zeny, chance = r.mode === 'fix' ? r.chance / 1000 : 1, get = (r.lo + r.hi) / 2 * chance * sellOf(r.item) * SELL;
		out.push(get > spend ? ['warn', `Pode dar lucro sem fim no NPC: comprar tudo custa ${fmt(spend)} z e vender rende ${fmt(get)} z em média (com Discount e Overcharge).`] : ['ok', 'Não dá lucro comprando e vendendo no NPC.']);
	}
	if (r.item && own.some(o => o.id !== r.id && r.mats.some(m => m[0] === o.item) && o.mats.some(m => m[0] === r.item))) out.push(['warn', 'Dá volta com outra receita criada: uma faz o material da outra.']);
	if (r.own && r.exp && !r.alq) out.push(['warn', 'A EXP só vale com um nível de Alquimia.']);
	const twin = r.own && r.item && game.find(g => g.item === r.item);
	if (twin) out.push(['warn', `O jogo já tem uma receita deste item (${skillName(twin.skill)}). As duas vão aparecer; se preferir, mude a do jogo.`]);
	if (r.item && !stacks(r.item)) out.push(['ok', 'Não empilha: sai identificado, sem refino, e cada um ocupa um slot.']);
	if (r.own && r.item && created(r.item) && !r.day) out.push(['warn', 'Item criado sem limite por dia.']);
	if (r.nova) out.push(['ok', 'Falha, técnicas, estrelas e EXP seguem o nível de Alquimia.']);
	else if (!r.own) out.push(['ok', native ? 'Chance e quantidade continuam as da skill.' : 'Chance fixa: feita pela janela, esta receita não soma fama.'], ['ok', 'Os materiais mudam também na skill do jogo.']);
	return out;
}
/** O que mudou de `old` para `now` (null = excluída / original). */
export function diff(now, old, nameOf) {
	if (!now) return 'Excluída ou de volta à original';
	if (!old) return 'Primeira versão, ou criada de novo';
	const out = [], pct = n => `${String(n / 10).replace('.', ',')}%`, say = (k, name, f = String) => { if (now[k] !== old[k]) out.push(`${name}: ${f(old[k])} → ${f(now[k])}`); };
	say('on', 'No jogo', v => (v ? 'sim' : 'não')); say('item', 'Produto', nameOf); say('mode', 'Chance', v => ({ fix: 'fixa', skill: 'da skill', jogo: 'do jogo' })[v]);
	say('chance', 'Dá certo em', pct); say('adj', 'Ajuste', pct); say('lo', 'Mínimo'); say('hi', 'Máximo'); say('zeny', 'Zeny'); say('level', 'Nível de base'); say('alq', 'Nível de Alquimia'); say('exp', 'EXP (%)'); say('day', 'Limite por dia'); say('family', 'Família', v => v || 'padrão');
	const a = new Map(old.mats), b = new Map(now.mats);
	for (const [id, n] of b) if (a.get(id) !== n) out.push(a.has(id) ? `${nameOf(id)}: ${a.get(id)} → ${n}` : `+ ${n}× ${nameOf(id)}`);
	for (const id of a.keys()) if (!b.has(id)) out.push(`− ${nameOf(id)}`);
	return out.join(' · ') || 'Nada mudou';
}
