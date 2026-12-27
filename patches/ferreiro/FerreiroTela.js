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
/** Uma linha de ingrediente; `have` falso = só a quantidade. */
export const ing = (m, n, have = true) => linha(m, n, { nome: F.nome(m), tem: F.have(m), onde: F.onde(m)[0], have });
export const descricao = id => F.descricao(id).map(l => `<div>${esc(l)}</div>`).join('') || '<div>Sem descrição no client.</div>';
export const achou = (id, q) => !q || fold(F.nome(id)).includes(q) || String(id) === q;
