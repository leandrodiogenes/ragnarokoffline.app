/**
 * Ranking das dungeons próprias (#1647): recordes por dungeon, grupos, solo e personagens. Contrato: dungeon_rank.hpp (`@dungui rank ...`).
 *
 *   const r = montar({ call, prefs, save, redesenha, dungeons, recorde })     prefs.rank = { aba, d, k, o }; recorde(id) = recordes antigos da conta, em ms
 *   r.html()      a página, no lugar da ficha (lado = 'rank')      r.clique(alvo) -> true se era daqui      r.muda(alvo)      r.solta()   relê na próxima vez
 *
 * O Abismo é a dificuldade 11 a 20. tempoAbismo(dungeon) = minutos da luta nele.
 * Lista à esquerda e detalhe à direita, os dois com lugar fixo: escolher uma linha não empurra as outras. A nota e as medalhas são contas daqui.
 */
import { jobName } from 'UI/Components/GrupoWidget/GrupoWidget.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
import { DIFS, ROMANOS } from './DungeonNossas.js';

const GRAUS = ['I', 'II', 'III', 'IV', 'V'];
export const mmss = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
export const grande = n => (n >= 1e12 ? `${(n / 1e12).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} tri` : n >= 1e9 ? `${(n / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} bi` : n >= 1e6 ? `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : Math.round(n).toLocaleString('pt-BR'));
const quando = s => { const d = new Date(s * 1000); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`; };
const ABAS = [['q', 'Recordes'], ['g', 'Grupos'], ['s', 'Solo'], ['p', 'Personagens']];
const ORDENS = [['tempo', 'Melhor tempo'], ['dps', 'Mais dano por segundo'], ['dano', 'Mais dano no total'], ['golpe', 'Maior golpe'], ['nova', 'Mais recentes']];
/** Colunas dos personagens: [título, índice, texto, dica]. */
const PESSOA = [['Vitórias', 4, String, 'Quantas dungeons venceu'], ['Solo', 5, String, 'Vitórias sozinho, com as Provações'], ['Destaque', 6, String, 'Vezes em que fez mais dano que o resto do grupo'], ['Dano', 7, grande, 'Somado em todas as vitórias'],
	['DPS', 8, grande, 'O maior dano por segundo numa luta'], ['Golpe', 9, grande, 'O golpe mais forte contra um monstro de dungeon'], ['Mortes', 10, String, 'Em todas as vitórias'], ['Sem cair', 11, String, 'Vitórias sem morrer nenhuma vez']];

/** Pelo número do servidor: 0 a 2, e o Abismo de 11 a 20 (os do meio não existem; o map pula). */
const NIVEIS = Object.assign([...DIFS], Object.fromEntries(ROMANOS.map((r, i) => [11 + i, `Abismo ${r}`])));
/** Uma vitória da lista, com nomes nos campos. */
const V = ([id, d, k, prova, mao, gente, ms, dano, mortes, maior, sofreu, at, g]) => ({ id, d, k, prova, mao, gente, ms, dano, mortes, maior, sofreu, at, g });
/** Medalhas de uma vitória: [sinal, nome, o que quer dizer]. `limite` = tempo da luta, em ms. */
export function medalhas(v, limite) {
	return [
		...(v.ms <= limite * .4 ? [['⚡', 'Relâmpago', 'Venceu em até 40% do tempo da luta']] : []),
		...(v.mortes === 0 ? [['♥', 'Todos de pé', 'Ninguém caiu']] : []),
		...(v.sofreu === 0 ? [['◆', 'Intocável', 'Nenhuma área no chão acertou ninguém']] : []),
		...(v.gente === 1 && !v.prova ? [['★', 'Sozinho', 'Uma dungeon de grupo vencida por um só']] : []),
		...(v.mao ? [['✋', 'Na mão', 'Sem Auto Caça, do começo ao fim']] : [])];
}
/** Nota da vitória: S, A, B ou C, pelo tempo gasto, pelas quedas e pelos golpes de área. */
export function nota(v, limite) {
	const t = v.ms / Math.max(1, limite), n = (t <= .4 ? 3 : t <= .6 ? 2 : t <= .8 ? 1 : 0) + (v.mortes === 0 ? 3 : v.mortes <= 1 ? 2 : v.mortes <= 3 ? 1 : 0) + (v.sofreu <= v.gente ? 2 : v.sofreu <= v.gente * 4 ? 1 : 0);
	return n >= 7 ? 'S' : n >= 5 ? 'A' : n >= 3 ? 'B' : 'C';
}

export function montar({ call, prefs, save, redesenha, dungeons, recorde, tempoAbismo = () => 10 }) {
	const P = prefs.rank, dados = new Map(), pedindo = new Set(), por = new Map(dungeons.map(d => [d.id, d]));
	let sel = 0, erro = '', ordemPj = 4;
	const chave = () => (P.aba === 'q' ? 'quadro' : P.aba === 'p' ? 'pessoas' : `lista ${P.aba} ${P.d} ${P.k} ${P.o}`);
	const niveis = d => (d?.prova ? GRAUS.map(g => `Grau ${g}`) : NIVEIS), limite = v => (v.k > 10 ? (por.has(v.d) ? tempoAbismo(por.get(v.d)) : 10) : por.get(v.d)?.tempo[v.k] || 15) * 60000;
	function busca() {
		const k = chave();
		if (dados.has(k) || pedindo.has(k)) return;
		pedindo.add(k);
		call(`rank ${k}`).then(r => { dados.set(k, r); erro = ''; }).catch(e => { erro = e.message; }).finally(() => { pedindo.delete(k); if (k === chave()) redesenha(); });
	}
	const espera = n => `<div class="dgr-espera">${'<span class="ui-sk"></span>'.repeat(n)}</div>`;
	const vazio = t => `<div class="ui-empty dg-fill">${t}</div>`;
	const selos = v => medalhas(v, limite(v)).map(([s, n, t]) => `<i title="${n}: ${t}">${s}</i>`).join('');
	const gente = g => g.map(p => esc(p[0])).join(', ');

	function quadro(r) {
		const q = new Map(r.q.map(x => [`${x[0]}.${x[1]}`, x]));
		const celula = (d, k) => {
			const x = q.get(`${d.id}.${k}`), velho = recorde(d.id)[k > 10 ? k - 8 : k];
			const [n, ms, quem, aba] = !x ? [0, 0, '', 'g'] : d.prova || !x[2] ? [x[5], x[6], x[7], 's'] : [x[2], x[3], x[4], 'g'];
			if (!n) return `<td><span class="dgr-cel vazia" title="${velho ? 'Recorde de antes do ranking: não guardou o grupo nem o dano' : 'Ninguém venceu ainda'}"><b class="num">${velho ? mmss(velho) : '-'}</b><small>${velho ? 'antigo' : 'livre'}</small></span></td>`;
			return `<td><button class="dgr-cel" data-rank-ir="${d.id}.${k}.${aba}" title="${esc(quem)}. ${n} ${n > 1 ? 'vitórias' : 'vitória'}${!d.prova && x[5] ? `; sozinho: ${mmss(x[6])}, ${x[7]}` : ''}"><b class="num">${mmss(ms)}</b><small class="cut">${esc(quem)}</small></button></td>`;
		};
		const tabela = (l, cab, titulo, base = 0) => `<table class="ui-table dgr-quadro"><tr><th>${titulo}</th>${cab.map(c => `<th>${c}</th>`).join('')}</tr>${l.map(d => `<tr><td><b class="cut">${esc(d.n)}</b>${d.prova ? `<small class="cut">${esc(d.prova)}</small>` : ''}</td>${cab.map((_c, k) => celula(d, base + k)).join('')}</tr>`).join('')}</table>`;
		return `<div class="scroll"><p class="sm dgr-nota">${r.n ? `${r.n.toLocaleString('pt-BR')} ${r.n > 1 ? 'vitórias guardadas' : 'vitória guardada'}. Clique num tempo para ver quem foi.` : 'O ranking começa a contar agora: a próxima vitória já entra, com o grupo e o dano de cada um.'}</p>
			${tabela(dungeons.filter(d => !d.prova), DIFS, 'Em grupo')}${tabela(dungeons.filter(d => !d.prova), ROMANOS, 'Abismo', 11)}${tabela(dungeons.filter(d => d.prova), GRAUS.map(g => `Grau ${g}`), 'Provações')}</div>`;
	}
	function lista(r) {
		const l = r.l.map(V), v = l.find(x => x.id === sel) || l[0], valor = { tempo: x => mmss(x.ms), dps: x => `${grande(x.dano * 1000 / x.ms)}/s`, dano: x => grande(x.dano), golpe: x => grande(x.maior), nova: x => quando(x.at) }[P.o];
		if (!l.length) return vazio(P.aba === 'g' ? 'Nenhuma vitória em grupo com esse filtro.<br>Entram as lutas com dois personagens ou mais.' : 'Nenhuma vitória solo com esse filtro.<br>Entram as Provações e as dungeons vencidas por um personagem só.');
		const d = por.get(v.d), lim = limite(v), total = Math.max(1, v.dano);
		return `<div class="dgr-corpo"><div class="scroll">${l.map((x, i) => `<button class="dgr-linha ${x === v ? 'on' : ''}" data-rank-v="${x.id}"><span class="pos p${i + 1}">${i + 1}</span><span class="tx"><b class="cut">${gente(x.g)}</b><small class="cut">${esc(por.get(x.d)?.n || '?')}, ${niveis(por.get(x.d))[x.k] || ''}</small></span><span class="selos">${selos(x)}</span><span class="valor num">${valor(x)}</span><span class="nt ${nota(x, limite(x))}" title="Nota da vitória">${nota(x, limite(x))}</span></button>`).join('')}</div>
			<div class="scroll dgr-det"><div class="cab"><span class="nt g ${nota(v, lim)}">${nota(v, lim)}</span><div class="tx"><b class="cut">${esc(d?.n || '?')}</b><small>${niveis(d)[v.k] || ''}${v.mao ? ', na mão' : ''}, ${quando(v.at)}</small></div></div>
				<div class="dgr-nums">${[['Tempo', mmss(v.ms)], ['Dano por segundo', grande(v.dano * 1000 / v.ms)], ['Dano no total', grande(v.dano)], ['Maior golpe', grande(v.maior)], ['Mortes', v.mortes], ['Áreas que acertaram', v.sofreu]].map(([n, x]) => `<div class="ui-stat"><span>${n}</span><b class="num">${x}</b></div>`).join('')}</div>
				<h4>Quem estava</h4>${v.g.map(([nome, classe, nv, dano, mortes, maior, sofreu]) => `<div class="dgr-pj"><div><b class="cut">${esc(nome)}</b><small class="cut">${esc(jobName(classe))}, nível ${nv}</small></div><span class="num">${Math.round(dano * 100 / total)}%</span><span class="dgp-prog"><i style="width:${dano * 100 / total}%"></i></span><small class="num cut">${grande(dano * 1000 / v.ms)}/s, golpe de ${grande(maior)}, ${mortes} ${mortes === 1 ? 'morte' : 'mortes'}, ${sofreu} ${sofreu === 1 ? 'área' : 'áreas'}</small></div>`).join('')}
				<h4 class="gap">Medalhas</h4><div class="dgr-med">${medalhas(v, lim).map(([s, n, t]) => `<div><i>${s}</i><span><b>${n}</b><small>${t}</small></span></div>`).join('') || '<span class="sm">Nenhuma desta vez.</span>'}</div></div></div>`;
	}
	function pessoas(r) {
		if (!r.l.length) return vazio('Ninguém no ranking ainda.<br>Cada vitória soma para todos os que estavam nela, inclusive os do Auto Caça.');
		const melhor = i => r.l.reduce((a, b) => (b[i] > a[i] ? b : a)), firme = r.l.filter(x => x[4] >= 3).sort((a, b) => b[11] / b[4] - a[11] / a[4] || b[4] - a[4])[0];
		const cartas = [['Mais vitórias', melhor(4), x => `${x[4]}`], ['Quem carrega', melhor(6), x => `${x[6]} vezes o maior dano`], ['Mão pesada', melhor(9), x => `golpe de ${grande(x[9])}`], ['Difícil de derrubar', firme, x => `${Math.round(x[11] * 100 / x[4])}% das vitórias sem cair`]];
		const l = [...r.l].sort((a, b) => b[ordemPj] - a[ordemPj]);
		return `<div class="scroll"><div class="dgr-destaques">${cartas.map(([t, x, f]) => `<div class="${x ? '' : 'dim'}"><small>${t}</small><b class="cut">${x ? esc(x[1]) : 'ninguém ainda'}</b><span class="cut num">${x ? f(x) : 'pede 3 vitórias'}</span></div>`).join('')}</div>
			<table class="ui-table dgr-pessoas"><tr><th>Personagem</th>${PESSOA.map(([n, i, , t]) => `<th class="r"><button data-rank-pj="${i}" class="${i === ordemPj ? 'on' : ''}" title="${t}. Clique para ordenar">${n}</button></th>`).join('')}</tr>${l.map(x => `<tr><td><b class="cut">${esc(x[1])}</b><small class="cut">${esc(jobName(x[2]))}, nível ${x[3]}</small></td>${PESSOA.map(([, i, f]) => `<td class="r num ${i === ordemPj ? 'on' : ''}">${f(x[i])}</td>`).join('')}</tr>`).join('')}</table></div>`;
	}
	return {
		html() {
			busca();
			const r = dados.get(chave()), lst = P.aba === 'g' || P.aba === 's', d = por.get(P.d), off = lst ? '' : 'disabled', nv = P.d ? niveis(d) : P.aba === 's' ? [] : NIVEIS;
			const opcoes = dungeons.filter(x => P.aba !== 'g' || !x.prova);
			return `<div class="dgp-pane dgr"><div class="dgp-bar"><h4>Ranking</h4><span class="ui-seg">${ABAS.map(([k, n]) => `<button data-rank-aba="${k}" class="${k === P.aba ? 'on' : ''}">${n}</button>`).join('')}</span></div>
				<div class="dgr-filtro"><span class="ui-select"><select data-rank="d" ${off}><option value="0">Todas as dungeons</option>${opcoes.map(x => `<option value="${x.id}" ${x.id === P.d ? 'selected' : ''}>${esc(x.n)}</option>`).join('')}</select></span>
				<span class="ui-select"><select data-rank="k" ${off || (nv.length ? '' : 'disabled')}><option value="-1">${d?.prova ? 'Todos os graus' : 'Todas as dificuldades'}</option>${nv.map((n, i) => `<option value="${i}" ${i === P.k ? 'selected' : ''}>${n}</option>`).join('')}</select></span>
				<span class="ui-select"><select data-rank="o" ${off}>${ORDENS.map(([k, n]) => `<option value="${k}" ${k === P.o ? 'selected' : ''}>${n}</option>`).join('')}</select></span></div>
				<div class="dgr-tudo">${r ? { q: quadro, g: lista, s: lista, p: pessoas }[P.aba](r) : erro ? vazio(esc(erro)) : espera(9)}</div></div>
				<div class="dg-foot"><span class="dg-why">Nota: S, A, B ou C, pelo tempo, pelas quedas e pelos golpes de área que acertaram.</span><button class="ui-btn lg dg-go" data-lado="">Voltar para a dungeon</button></div>`;
		},
		clique(alvo) {
			const x = alvo.closest('[data-rank-aba],[data-rank-v],[data-rank-ir],[data-rank-pj]'), s = x?.dataset;
			if (!x) return false;
			if (s.rankAba) { P.aba = s.rankAba; if (P.aba === 'g' && por.get(P.d)?.prova) { P.d = 0; P.k = -1; } if (P.aba === 's' && !P.d) P.k = -1; sel = 0; }
			else if (s.rankV) sel = +s.rankV;
			else if (s.rankPj) ordemPj = +s.rankPj;
			else { const [d, k, a] = s.rankIr.split('.'); Object.assign(P, { d: +d, k: +k, aba: a, o: 'tempo' }); sel = 0; }
			save(); redesenha();
			return true;
		},
		muda(alvo) {
			const k = alvo.dataset.rank;
			if (!k) return;
			P[k] = k === 'o' ? alvo.value : +alvo.value;
			if (k === 'd') P.k = -1;
			sel = 0;
			save(); redesenha();
		},
		solta() { dados.clear(); erro = ''; },
	};
}
