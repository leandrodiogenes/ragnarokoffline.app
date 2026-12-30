/**
 * Pedaços de tela da janela do Ferreiro e do admin dele (épico 88): etiqueta da faixa, linhas da receita e filtros. O que serve a outro ofício fica no OficioTela.js.
 */
import F, { FAIXA, FAIXA_CLS, LUGAR } from './Ferreiro.js';
import { esc, fold, ing as linha } from 'UI/Components/CraftKit/OficioTela.js';

export { apaga, esc, fillSlots, fmt, fold, gira, horas, lido, quanto, slot, zen } from 'UI/Components/CraftKit/OficioTela.js';
export const tag = f => `<span class="ui-tag fx ${FAIXA_CLS[f]}">${FAIXA[f]}</span>`;
export const lugar = id => LUGAR[F.info(id).lugar];
export const lugarIgual = (id, l) => l === '' || F.info(id).lugar === +l || (+l === 10 && F.info(id).lugar >= 8);
export const optLugar = () => '<option value="">Toda posição</option>' + [0, 1, 2, 3, 4, 5, 6, 7, 10].map(n => `<option value="${n}">${LUGAR[n]}</option>`).join('');
const MK = [['·', 'Falta material ou nível'], ['!', 'Dá para fazer'], ['✓', 'Você já tem']];
export const marca = id => { const m = F.marca(id); return `<span class="mk m${m}" title="${MK[m][1]}">${MK[m][0]}</span>`; };
const CADEADO = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2" y="5.2" width="8" height="5.6" rx="1"/><path d="M3.8 5V3.6a2.2 2.2 0 0 1 4.4 0V5"/></svg>', CERTO = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 6.5 4.8 9 10 3"/></svg>';
/** Nível de Ferreiro que algo pede: cadeado se ainda não abriu. Largura fixa. */
export const seloNivel = n => { const no = n > (F.st?.lv || 0); return `<span class="fe-nv ${no ? 'no' : ''}" title="${no ? `Abre no nível ${n} de Ferreiro. O seu é ${F.st?.lv}` : 'O seu nível já faz'}">${no ? CADEADO : CERTO}Nível ${n}</span>`; };
/** Como a peça está para você: [chave do filtro, texto, sinal]. */
export function situacao(id) {
	const n = F.nivelPeca(id) - (F.st?.lv || 0);
	return F.tem(id) ? ['ok', 'Você já tem', '✓'] : n > 0 ? ['lock', `Falta${n === 1 ? '' : 'm'} ${n} ${n === 1 ? 'nível' : 'níveis'}`, '•'] : F.falta(F.receita(id)).length ? ['mat', 'Falta material', '…'] : ['go', 'Dá para fazer', '!'];
}
/** Uma linha de ingrediente; `have` falso = só a quantidade. */
export const ing = (m, n, have = true) => linha(m, n, { nome: F.nome(m), tem: F.have(m), onde: F.onde(m)[0], have });
export const descricao = id => F.descricao(id).map(l => `<div>${esc(l)}</div>`).join('') || '<div>Sem descrição no client.</div>';
export const achou = (id, q) => !q || fold(F.nome(id)).includes(q) || String(id) === q;
