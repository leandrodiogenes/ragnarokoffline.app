/**
 * UI/Components/Descanso/ResumoGrupo.js — a caça de cada membro do grupo, somada desde um momento (#1915). Serve ao Modo descanso e a quem mais
 * precisar de "enquanto você não olhava" (o grupo caçando com o jogo fechado, #437).
 *
 *   const conta = new ContaDaCaca();
 *   conta.recebe(linhas);                 // a resposta de `@grupoui caca`; a primeira vira o ponto de partida. Devolve os itens novos marcados
 *   conta.de(cid)                         // { t, exp, jexp, abates, mortes, zeny, itens: [[id, quantos, marca]] } desde o começo
 *                                         // itens na ordem: `conta.fixos` (ids, na ordem deles), cartas, os de MVP e o resto pelo valor total
 *                                         // (`conta.valor(id)`, zeny por unidade); os de `conta.ocultos` (Set) por último
 *   conta.total()                         // o mesmo, somando todos
 *   tabela(linhas)                        // elemento com a tabela: linhas = [{ nome, ...conta.de(cid) }]
 *
 * O servidor conta por sessão de caça, que o jogador pode zerar no meio: um número menor que o de antes recomeça do zero, sem ficar negativo.
 */
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';

export const curto = n => {
	n = Number(n) || 0;
	const a = Math.abs(n), f = (v, u) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: v >= 100 ? 0 : 1 })} ${u}`;
	return a >= 1e12 ? f(n / 1e12, 'tri') : a >= 1e9 ? f(n / 1e9, 'bi') : a >= 1e6 ? f(n / 1e6, 'mi') : Math.round(n).toLocaleString('pt-BR');
};
export const duracao = s => { const m = Math.floor((Number(s) || 0) / 60); return m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : `${m} min`; };

const CAMPOS = ['t', 'exp', 'jexp', 'abates', 'mortes', 'zeny'];
export class ContaDaCaca {
	constructor() { this.quem = new Map(); this.fixos = []; this.ocultos = new Set(); this.valor = () => 0; }
	/** Posição de um item na lista: fixado (0), carta (1), de MVP (2), o resto (3), ocultado (4). */
	lugar(id, marca) { return this.fixos.includes(id) ? 0 : this.ocultos.has(id) ? 4 : marca === 1 ? 1 : marca ? 2 : 3; }
	recebe(linhas) {
		const novos = [];
		for (const [cid, estado, t, exp, jexp, abates, mortes, zeny, itens] of linhas || []) {
			const agora = { t, exp, jexp, abates, mortes, zeny };
			let q = this.quem.get(cid);
			const primeira = !q;
			if (primeira) this.quem.set(cid, q = { estado, antes: agora, soma: Object.fromEntries(CAMPOS.map(k => [k, 0])), tem: new Map(), itens: new Map() });
			const zerou = t < q.antes.t;
			for (const k of CAMPOS) q.soma[k] += zerou ? agora[k] : agora[k] - q.antes[k];
			if (zerou) q.tem.clear();
			for (const [id, got, marca] of itens || []) {
				// A lista vem com no máximo 40 itens. Cheia, um que aparece agora pode ser de antes: só conta se for o primeiro dele.
				const mais = primeira || (!zerou && !q.tem.has(id) && itens.length >= 40 && got > 1) ? 0 : got - (q.tem.get(id) || 0);
				q.tem.set(id, got);
				if (mais <= 0) continue;
				q.itens.set(id, { quantos: (q.itens.get(id)?.quantos || 0) + mais, marca });
				if (marca) novos.push({ cid, id, quantos: mais, marca });
			}
			q.antes = agora; q.estado = estado;
		}
		return novos;
	}
	estado(cid) { return this.quem.get(cid)?.estado; }
	de(cid) {
		const q = this.quem.get(cid);
		const itens = q ? [...q.itens].map(([id, i]) => ({ i: [id, i.quantos, i.marca], l: this.lugar(id, i.marca), f: this.fixos.indexOf(id), v: i.quantos * (Number(this.valor(id)) || 0) }))
			.sort((a, b) => a.l - b.l || (a.l ? b.v - a.v : a.f - b.f)).map(x => x.i) : [];
		return { ...Object.fromEntries(CAMPOS.map(k => [k, q?.soma[k] || 0])), itens };
	}
	total() {
		const r = { ...Object.fromEntries(CAMPOS.map(k => [k, 0])), itens: [] };
		for (const cid of this.quem.keys()) { const d = this.de(cid); for (const k of CAMPOS) r[k] += d[k]; }
		return r;
	}
}

export const CSS = `
.rg{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.rg th{font-weight:400;color:var(--ui-tx-2);text-align:right;padding:4px 10px;white-space:nowrap}
.rg td{text-align:right;padding:5px 10px;border-top:1px solid var(--ui-line);height:46px;white-space:nowrap}
.rg :is(th,td):first-child{text-align:left;padding-left:0;max-width:170px;overflow:hidden;text-overflow:ellipsis}
.rg :is(th,td):last-child{text-align:left;width:270px;padding-right:0}
.rg .rg-i{display:flex;gap:3px;align-items:center;color:var(--ui-tx-2)}
.rg tr.tt td{font-weight:600}`;
export function tabela(linhas, mostra = 6) {
	const t = document.createElement('table');
	t.className = 'rg';
	t.innerHTML = '<thead><tr><th>Personagem</th><th>Abates</th><th>EXP</th><th>Mortes</th><th>Itens</th></tr></thead><tbody></tbody>';
	for (const l of linhas) {
		const tr = t.tBodies[0].insertRow();
		if (l.todos) tr.className = 'tt';
		for (const v of [l.nome, curto(l.abates), curto(l.exp), String(l.mortes)]) tr.insertCell().textContent = v;
		const c = document.createElement('div');
		c.className = 'rg-i';
		if (l.todos) c.textContent = `${curto(l.zeny)} de zeny`;
		else if (!l.itens.length) c.textContent = 'nenhum';
		else {
			for (const [id, n] of l.itens.slice(0, mostra)) c.append(ItemSlot.create({ ITID: id, IsIdentified: 1 }, { count: n }));
			if (l.itens.length > mostra) c.append(`+${l.itens.length - mostra}`);
		}
		tr.insertCell().append(c);
	}
	return t;
}
