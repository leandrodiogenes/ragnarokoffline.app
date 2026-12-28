/**
 * NpcReceitas — começar um NPC de uma receita pronta (épico 94), e não de uma tela vazia.
 *   open({ dialog, close, windows(), pickMob, saveMission(missão) -> id, fail, make(parte do npc) })
 * Cada receita devolve só o que muda num NPC em branco; aparência e lugar são os de sempre.
 */
import { blankGo, blankOption, blankPage } from './NpcTexto.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const P = (u, talk, acts = [], opts = [], more = {}) => ({ ...blankPage(u), talk, acts, opts, ...more });
const O = (text, page = 0, conds = []) => blankOption(text, page ? blankGo('p', { page }) : blankGo(), conds), W = (text, window) => blankOption(text, blankGo('w', { window }));
const x = (k, ...v) => ({ k, v: v.map(String) }), talk = pages => ({ kind: 'conversa', pages });

const win = (ctx, ...names) => ctx.windows().find(w => names.some(n => w.label.toLowerCase().includes(n)))?.id || '';
const LIST = [
	['Em branco', 'Só uma fala, para montar do zero', () => talk([P(1, 'Olá!')])],
	['Abre uma janela', 'Alquimia, Forja, Mercado… a que você escolher', () => ({ kind: 'janela' })],
	['Loja', 'Vende os itens que você escolher', () => ({ kind: 'loja' })],
	['Kafra', 'Salvar o retorno, depósito e identificar', () => talk([P(1, 'Bem-vindo à Kafra Corp.\nEm que posso ajudar?', [], [O('Salvar aqui', 2), O('Abrir a Kafra', 3), O('Identificar tudo', 4), O('Nada, obrigado')]), P(2, 'Seu ponto de retorno agora é aqui.', [x('salva', '-', 0, 0)]), P(3, 'Aqui está a sua Kafra.', [x('kafra')]), P(4, 'Todos os seus itens foram identificados.', [x('ident')])])],
	['Missão de entrega', 'Pede itens e paga com EXP, uma vez por dia', () => talk([P(1, 'Preciso de ajuda.\nVocê traz 10 Jellopy para mim?', [], [O('Aqui estão', 2, [x('item', 909, 10)]), O('Vou buscar')]), P(2, 'Muito obrigado! Volte amanhã, tenho mais.', [x('cobra', 909, 10), x('exp', 100000, 50000)], [], { limit: 2 })])],
	['Missão de caça', 'Matar monstros, com o diário do jogo contando', async ctx => {
		const id = await ctx.saveMission({ name: 'Limpar a área', about: 'Um caçador pediu ajuda com os monstros da região.', kills: [[1002, 10]], items: [], repeat: 1, hours: 0 });
		return talk([P(1, 'A região está cheia de bicho.\nQuer ganhar um trocado?', [], [O('Aceito', 2, [x('missao', id, 0)]), O('Terminei', 3, [x('missao', id, 2)]), O('Quanto falta?', 4, [x('missao', id, 1)]), O('Até mais')]), P(2, 'Boa caçada! Confira o diário.', [x('missao', id)]), P(3, 'Belo trabalho! Volte amanhã.', [x('entrega', id), x('exp', 100000, 50000), x('daz', 50000)]), P(4, 'Ainda falta um pouco. O diário (Alt+U) mostra quantos.')]);
	}],
	['Serviço pago', 'Cobra zeny e faz algo, como zerar pontos', () => talk([P(1, 'Posso zerar os seus pontos.', [], [O('Zerar as skills (5.000)', 2, [x('zeny', 5000)]), O('Zerar os status (5.000)', 3, [x('zeny', 5000)]), O('Não, obrigado')]), P(2, 'Pronto!', [x('cobraz', 5000), x('zera', 1)]), P(3, 'Pronto!', [x('cobraz', 5000), x('zera', 2)])])],
	['Troca de itens', 'Um item por outro, quantas vezes quiser', () => talk([P(1, 'Troco 10 Jellopy por 1 Red Potion.', [], [O('Quero trocar', 2, [x('item', 909, 10)]), O('Agora não')]), P(2, 'Feito!', [x('troca', 909, 10, 501, 1)])])],
	['Refinador', 'Conversa e abre a Forja', ctx => talk([P(1, 'Seu equipamento pode ficar mais forte.\nVamos ver?', [], [W('Abrir a Forja', win(ctx, 'forja')), O('Agora não')])])],
	['Encantador', 'Conversa e abre a Oficina de Afixos', ctx => talk([P(1, 'Posso mexer nos afixos do seu equipamento.', [], [W('Abrir a oficina', win(ctx, 'afixo', 'oficina')), O('Agora não')])])],
	['Mestre de classe', 'Muda a classe de quem pode', () => talk([P(1, 'Você está pronto para o próximo passo?', [], [O('Quero ser Knight', 2, [x('classe', 1), x('joblv', 40)]), O('Ainda não')]), P(2, 'Parabéns! Você agora é Knight.', [x('muda', 7), x('efeito', 338)])])],
	['Aluguel de montaria', 'Montaria, carrinho e falcão, por um preço', () => talk([P(1, 'Do que você precisa?', [], [O('Montaria (3.500)', 2, [x('zeny', 3500)]), O('Carrinho (1.900)', 3, [x('zeny', 1900)]), O('Falcão (4.000)', 4, [x('zeny', 4000)]), O('Nada, obrigado')]), P(2, 'Cuide bem dela!', [x('cobraz', 3500), x('montaria')]), P(3, 'Boas vendas!', [x('cobraz', 1900), x('carrinho')]), P(4, 'Ele é manso.', [x('cobraz', 4000), x('falcao')])])],
	['Porteiro', 'Só deixa passar quem cumpre o requisito', () => talk([P(1, 'Alto! Daqui para a frente é perigoso.', [], [blankOption('Quero passar', blankGo('m', { map: 'prontera', x: 156, y: 180 }), [x('nivel', 100)]), O('Já vou')])])],
	['Desafio de monstros', 'Três ondas, com prêmio uma vez por dia', () => talk([P(1, 'Aguenta três ondas de monstros?', [], [O('Pode mandar', 2), O('Hoje não')]), P(2, 'Eles vêm aí!', [x('ondas', 0, 5, 1002, 5, 1113, 5, 1063, 8)])])],
];
export function open(ctx) {
	const dlg = ctx.dialog(`<h3>Começar de quê?</h3><span class="hint">Cada receita já funciona. Depois é só trocar os textos, os itens e os números.</span><div class="nc-its" style="flex:1;min-height:0">${LIST.map((r, i) => `<div class="nc-it" data-r="${i}"><b>${esc(r[0])}</b><span class="hint">${esc(r[1])}</span></div>`).join('')}</div><div class="acts"><span class="grow"></span><button class="ui-btn" data-x>Cancelar</button></div>`, 'wide');
	dlg.addEventListener('click', async e => {
		if (e.target.closest('[data-x]')) { ctx.close(); return; }
		const i = e.target.closest('[data-r]')?.dataset.r;
		if (i === undefined) return;
		try { const part = await LIST[i][2](ctx); ctx.close(); ctx.make(part); } catch (error) { ctx.fail(error); }
	});
}
