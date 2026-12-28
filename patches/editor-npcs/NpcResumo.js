/**
 * NpcResumo — a conversa em português e os avisos (épico 94).
 *   summary(npc) -> [frase em HTML]        // o que ele faz, uma linha por opção da primeira fala
 *   problems(npc) -> [{ u, text }]         // não impedem de salvar: prêmio sem fim, opção que nunca aparece, fala a que nada leva
 */
import { ACT, COND, Known, sentence } from './NpcPecas.js';
import { words } from './NpcMapa.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LIMIT = ['', 'uma vez por personagem', 'uma vez por dia', 'uma vez por conta', 'uma vez por dia, por conta'];
/** O que acontece da fala `p` até a próxima escolha do jogador, passando pelas falas que só seguem adiante. */
const chain = (p, by) => { const out = []; for (let q = p; q && !out.includes(q); q = !q.opts.length && q.go.t === 'p' ? by.get(q.go.page) : null) out.push(q); return out; };
const does = (p, by) => { const all = chain(p, by).flatMap(q => [...q.acts.filter(a => a.k !== 'prepara').map(a => sentence(ACT, a)), ...(q.limit ? [LIMIT[q.limit]] : [])]); return all.length > 6 ? `${all.slice(0, 6).join(', ')} e mais ${all.length - 6} coisas` : all.join(', '); };

export function summary(n) {
	const first = n.pages[0], by = new Map(n.pages.map(p => [p.u, p]));
	if (!first) return [];
	const out = [];
	if (n.see.length) out.push(`Só aparece para quem ${esc(n.see.map(c => sentence(COND, c)).join(' e '))}.`);
	const start = chain(first, by), at = start.at(-1), begin = does(first, by);   // a fala em que ele escolhe
	if (begin) out.push(`Ao clicar, ele ${esc(begin)}.`);
	for (const d of start.flatMap(p => p.detours)) { const q = by.get(d.page); out.push(`Se ele ${esc(d.conds.map(c => sentence(COND, c)).join(' e '))}, ouve “${esc(q ? words(q, 40) : '…')}”${q && does(q, by) ? `, e ele ${esc(does(q, by))}` : ''}.`); }
	for (const o of at.opts) {
		const q = o.go.t === 'p' ? by.get(o.go.page) : null, what = q ? does(q, by) : '', when = o.conds.map(c => sentence(COND, c)).join(' e ');
		const end = o.go.t === 'm' ? `vai para ${o.go.map}` : o.go.t === 'w' ? 'abre uma janela' : what ? `ele ${what}` : '';
		out.push(`${when ? `Se ele ${esc(when)}, pode` : 'Pode'} escolher <b>${esc(o.text || '…')}</b>${end ? `: ${esc(end)}` : ''}.`);
	}
	return out.length ? out : ['Ele só fala.'];
}

/** Marca com prazo segura o prêmio como o limite: a fala põe uma marca que alguma opção exige não ter. */
function held(n, p) {
	if (p.limit || p.acts.some(a => ACT[a.k]?.pays || a.k === 'missao')) return true;
	const put = p.acts.filter(a => a.k === 'marca' || a.k === 'soma').map(a => String(a.v[0]));
	return n.pages.some(q => q.opts.some(o => o.go.t === 'p' && o.go.page === p.u && o.conds.some(c => (c.k === 'semmarca' && put.includes(String(c.v[0]))) || c.k === 'missao')));
}
export function problems(n) {
	const out = [];
	for (const p of n.pages) {
		if (p.acts.some(a => ACT[a.k]?.gives) && !held(n, p)) out.push({ u: p.u, text: `“${words(p, 26)}” dá algo sem cobrar, sem limite e sem marca: dá para repetir sem fim.` });
		for (const o of p.opts) {
			const key = c => String(c.v[0]), has = o.conds.filter(c => c.k === 'marca').map(key), not = o.conds.filter(c => c.k === 'semmarca').map(key);
			if (has.some(x => not.includes(x))) out.push({ u: p.u, text: `“${o.text}” nunca aparece: pede ter e não ter a mesma marca.` });
			const quests = o.conds.filter(c => c.k === 'missao');
			if (quests.length > 1 && new Set(quests.map(key)).size < quests.length) out.push({ u: p.u, text: `“${o.text}” nunca aparece: pede dois estados da mesma missão.` });
		}
	}
	const asks = new Set(n.pages.flatMap(p => [...p.opts, ...p.detours].flatMap(o => o.conds)).filter(c => c.k === 'marca' || c.k === 'conta').map(c => Number(c.v[0])));
	const puts = new Set(n.pages.flatMap(p => p.acts).filter(a => ['marca', 'soma', 'pede', 'ondas'].includes(a.k)).map(a => Number(a.v[0])));
	for (const id of asks) if (!puts.has(id) && Known.marks.has(id)) out.push({ u: n.pages[0].u, soft: 1, text: `Este NPC pergunta pela marca “${Known.marks.get(id).name}”, mas não a põe. Outro NPC precisa pôr.` });
	return out;
}
