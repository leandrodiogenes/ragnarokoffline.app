/**
 * Assuntos do "Como funciona" das Dungeons (#1845), no WinGuide. Os números vêm do servidor (`nossas` e `premios`): mudou no Configurar, muda aqui.
 *   topics(T)   T = { Premios, ab: () => nossas.ab ou undefined, nome: id => nome do item }
 * Não entra explicação de uma dungeon: isso é a aba Como fazer de cada uma.
 */
import G from 'UI/Components/UiTheme/WinGuide.js';
import { ARCANOS, ROMANOS } from './DungeonNossas.js';

const num = (n, casas = 1) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const pc = n => `${num(n)}%`;
/** Chance de haver ao menos uma nas três cartas da mesa; p em décimos de %. */
const naMesa = p => (p ? pc((1 - (1 - p / 1000) ** 3) * 100) : '–');
const SEAL = 59878, PASSE = 59879, CORACAO = 59870, MINUTO = 59881;
/** Cor da marca no chão (a mesma do DungeonAreas), com o nome ao lado. */
const cor = (c, n) => `<span class="dg-cor" style="--c:${c}"></span><b>${n}</b>`;   // tema: dado (cor da marca no chão)

export const topics = T => {
	const P = T.Premios, c = P.pr?.c, ab = T.ab(), it = id => G.item(id, T.nome(id)), espera = '<p>Os números aparecem quando o servidor responder.</p>';
	return [
		{ id: 'inicio', icon: '🚀', name: 'Começo rápido', html: () => G.lead('Vença o chefe com o seu grupo e abra um baú. Quanto maior a dificuldade, melhor o baú.')
			+ G.steps([['Escolha a dungeon', 'Na aba <b>Nossas</b>. Os sete quadradinhos são os dias da semana em que ela abre.'], ['Leia Como fazer', 'O passo a passo da luta: o que cada golpe faz e como responder.'], ['Escolha a dificuldade', 'Na Visão geral. Comece pelo Normal.'], ['Entre', 'O grupo inteiro vai junto. Quem está sem client luta no Auto Caça.'], ['Abra o baú', 'No resultado da luta. O que não couber na mochila fica guardado.']])
			+ G.note('Perder não custa nada: <b>só a vitória gasta o baú do dia</b>.', 'ok')
			+ G.h('O caminho de quem está evoluindo') + G.p('Normal → Difícil → Pesadelo → <b>Abismo</b>, do I ao X. As peças dos baús, o Ferreiro e o Encantador são o que leva de um para o outro.') + G.go('dif', 'Escolher a dificuldade') },
		{ id: 'abas', icon: '🗂️', name: 'As três abas', html: () => G.table(['Aba', 'O que é', 'Como entra'], [
				['<b>Nossas</b>', 'Feitas para este servidor, para o fim de jogo, e as Provações', 'Pelo botão Entrar, daqui mesmo'],
				['<b>Oficiais</b>', 'As instâncias do jogo que dá para repetir', 'Pelo NPC (Ir até a entrada). Algumas têm Entrar direto'],
				['<b>História</b>', 'Fazem parte de uma quest ou da troca de classe', 'Pelo NPC da história']])
			+ G.h('Nas oficiais') + G.p('<b>Pronta</b> quer dizer que o NPC abre para você agora: o servidor já conferiu nível, quests, grupo e a espera para repetir.')
			+ G.p('O líder do grupo abre a dungeon, e depois cada um entra. O grupo pode ter só você, a não ser que a lista peça dois. Com <b>Entrar direto</b>, os seus personagens sem client vão junto, e a sua história não muda.')
			+ G.p('<b>Vida efetiva:</b> alguns chefes só recebem parte do dano, e esse número já faz a conta.')
			+ G.note('Com uma oficial aberta, um quadro na tela mostra o tempo que falta. Lá dentro, <b>Chamar o grupo</b> traz quem está sem client.') },
		{ id: 'luta', icon: '⚔️', name: 'Como a luta funciona', html: () => G.lead('O painel no alto da tela diz a etapa, a vida do chefe e o que fazer agora.')
			+ G.cards([['⛔', 'A vida do chefe para', 'Em certos pontos ela não desce mais até você resolver a mecânica da etapa. O risco na barra mostra onde.'],
				['⏱️', 'O tempo acaba', 'Passou do limite, a dungeon é perdida, mesmo com o grupo de pé.'],
				['💀', 'Levantar é contado', 'Quem cai levanta sozinho em alguns segundos e gasta uma chance do grupo. Skill e item gastam igual. Sem chances, quem cai fica no chão.'],
				['🤖', 'O Auto Caça ajuda', 'Ele sai das marcas e ataca o alvo certo, mas demora um pouco para reagir. Resolver a mecânica é com você. Quando a luta termina, ele se desliga.']])
			+ G.h('Golpes de que não dá para desviar') + G.p('O <b>golpe do chefe</b> em quem ele mira e a <b>onda</b> na sala toda. Resistência ao elemento e redução contra a raça e contra chefes cortam até 60% deles; com comida e revestimento, até 70%.')
			+ G.p(`<b>${T.nome(MINUTO)}</b> na mochila paga a primeira queda do grupo, sem gastar chance. Não vale nas Provações.`) },
		{ id: 'marcas', icon: '🎯', name: 'Marcas no chão', html: () => G.lead('A marca enche e explode quando fica cheia. O que está pintado é exatamente o que acerta.')
			+ G.table(['Cor', 'O que fazer'], [
				[cor('#ff5a2a', 'Vermelha'), '<b>Saia.</b> Círculo, faixa, listra ou fatia'],
				[cor('#8cf2ff', 'Azul-claro'), '<b>Entre.</b> Só quem está dentro se salva'],
				[cor('#ffdb4d', 'Dourada, com anéis'), '<b>Entrem todos.</b> O meteoro se divide entre quem está dentro'],
				[cor('#f240e6', 'Rosa, em volta de alguém'), '<b>Afaste-se dos outros</b> se for você; se não for, fique longe'],
				[cor('#ffc72e', 'Amarela') + ' e ' + cor('#6673ff', 'azul'), '<b>Cada um no seu lado:</b> ☀ no amarelo, ☾ no azul'],
				[cor('#59bfff', 'Aro azul no chefe'), 'Só vale o golpe dado <b>de dentro</b> dele'],
				[cor('#73ffb8', 'Verde-claro, tracejada'), '<b>Fique dentro</b>, se você é um dos ligados pelo The Lovers'],
				[cor('#cc8cff', 'Lilás'), '<b>Passe por cima</b> para pegar: minério ou alma'],
				[cor('#ff9e29', 'Laranja'), 'Fogueira, que tira o frio, ou forja, onde se entrega o minério']])
			+ G.p('O aro dourado embaixo de um monstro marca <b>quem derrubar agora</b>.') },
		{ id: 'mecanicas', icon: '🌀', name: 'Mecânicas', html: () => G.lead('As mais comuns. O aviso no alto da tela sempre diz qual é a da vez.')
			+ G.table(['Mecânica', 'Como responder'], [
				['Ponteiros', 'Giram em volta do centro: ande logo atrás de um deles'], ['Listras', 'Vá para o vão e, quando explodir, volte'], ['Parede que vem vindo', 'Só há um vão: fique na altura dele'],
				['Redemoinho', 'Puxa três vezes para o centro: corra para longe'], ['Coroa de fogo', 'Primeiro saia de perto do chefe; depois volte para junto dele'], ['Sequência de placas', 'Decore a ordem e pise em cada uma na sua vez'],
				['Guardiões', 'Só o marcado sofre dano. Há prazo, e no fim dele a sala explode'], ['Escudo ou eclipse', 'Quebre o escudo; se não der tempo, corra para o círculo claro'], ['Ajudantes', 'Andam até o chefe para curá-lo: derrube antes'],
				['Frio', 'Sobe de 1 a 10. Chegue perto de uma fogueira antes do 10'], ['Raio', 'Quem o carrega corre para um para-raios apagado'], ['Ampulheta', 'Quebre a tempo, ou a vida dele volta ao que era'],
				['Cópias', 'Só o marcado é o verdadeiro; bater nas outras machuca você'], ['Investida', 'Saia da faixa. Quando ele bate na parede, fica aberto'], ['Terreno', 'Leve o chefe para dentro do círculo aceso e use o elemento contrário']]) },
		{ id: 'dificuldades', icon: '📈', name: 'Dificuldades', html: () => G.table(['', 'Normal', 'Difícil', 'Pesadelo', 'Abismo'], [
				['Vida do chefe', 'a menor', 'cerca de 1,6x', 'cerca de 2,4x', ab ? `${num(ab.vida[0] / 1000)}x a ${num(ab.vida[9] / 1000)}x a do Pesadelo` : 'acima do Pesadelo'],
				['Tempo para sair da marca', 'o maior', 'menor', 'o menor', 'o do Pesadelo'], ['Golpe do chefe', 'fraco', 'médio', 'forte', 'forte'],
				['Chances de levantar', '3', '3', '1', ab ? `1 até o ${ROMANOS[ab.rev - 1] || '–'}, depois nenhuma` : '–'],
				['Carta no baú', 'não', 'sim', 'sim', 'sim'], [it(CORACAO), 'não', 'não', 'sim', 'sim'], ['Quando abre', 'sempre', 'sempre', 'sempre', 'vencendo o Pesadelo dela']])
			+ G.h('O que muda no Pesadelo') + G.p('Mais marcas ao mesmo tempo, menos tempo para sair, e algumas dicas somem: a ordem das placas fica só na memória, e o lugar seguro apaga antes de explodir. Do Difícil em diante, a ordem dos guardiões é sorteada.')
			+ G.p('Os números de cada dungeon estão na Visão geral dela.') + G.go('dif', 'Ver as dificuldades') },
		{ id: 'abismo', icon: '🕳️', name: 'Abismo', html: () => G.lead('Dez níveis acima do Pesadelo, na mesma dungeon, com regras próprias.') + (ab ? G.steps([['Abra', 'Vença a dungeon no Pesadelo. Isso abre o Abismo nela.'], ['Suba', 'Vencer um nível abre o próximo em <b>todas</b> as que você já venceu no Pesadelo.'], ['Encante', 'Os materiais do Abismo são os do Encantador.']])
			+ G.cards([['⏱️', 'Pouco tempo', `${ab.tempo}% do tempo do Pesadelo, uns 10 minutos.`], ['🩸', 'Cicatriz', `Cada erro tira ${ab.cica}% da sua vida máxima até o fim da luta, no máximo 60%. No painel, é a parte vermelha da sua barra.`],
				['🌀', 'Duas mecânicas juntas', `Do ${ROMANOS[ab.dupla - 1] || '–'} em diante. Sempre sobra lugar para ir.`], ['🤖', 'Auto Caça mais lento', `Desvia ${num((ab.bot[0] + ab.bot[1]) / 1000, 2)} s depois do aviso no I e ${num((ab.bot[0] + ab.bot[1] * 10) / 1000, 2)} s no X.`]])
			+ G.table(['Nível', 'Vida', 'Levantar', 'Mecânicas', 'A mais no baú'], ROMANOS.map((r, i) => [`<b>${r}</b>${i < ab.ate ? ' ✓' : ''}`, `${num(ab.vida[i] / 1000)}x`, i < ab.rev ? '1 chance' : 'ninguém', i + 1 >= ab.dupla ? 'duas juntas' : 'uma por vez', P.doAbismo(i + 1).map(([id, n]) => `${n} ${T.nome(id)}`).join(', ')]))
			+ G.p('A vida é em relação ao Pesadelo da mesma dungeon. ✓ é nível que você já venceu. Cada luta também tem um <b>Arcano</b>, o assunto seguinte.') : espera) + G.go('ab', 'Ver o Abismo') },
		{ id: 'arcano', icon: '🃏', name: 'Arcano', html: () => G.lead('É a carta de Tarô que põe uma regra a mais na sua próxima luta no Abismo.')
			+ G.steps([['Veja qual é', 'Ela aparece na caixa do Abismo, antes de entrar. Vale para qualquer dungeon.'], ['Lute com a regra', 'Perdeu? O Arcano continua o mesmo na próxima tentativa.'], ['Vença e leve', 'Com baú, a carta é sua, e o jogo sorteia outro Arcano.']])
			+ G.note(`<b>Para que serve o Trocar:</b> não gostou da regra que saiu? O botão sorteia outro Arcano na hora, sem lutar e de graça, <b>uma vez por dia</b>. O que você trocou não se perde: pode sair de novo depois.${ab?.arc ? ` Hoje você ${ab.arc[1] ? 'ainda pode trocar' : 'já trocou'}.` : ''}`, 'ok')
			+ G.p('Do <b>Abismo VI em diante</b> a carta sai <b>invertida</b>: a mesma regra, mais dura, e é outra carta para ganhar. Saem primeiro as que faltam para você.')
			+ G.table(['Arcano', 'A regra', 'O que fazer', 'Invertida', 'Suas'], ARCANOS.map(([id, n, regra, dica, , inv], i) => [`<span class="it"><span class="islot" data-slot="${id}"></span><b>${n}</b></span>`, regra, dica, inv, `${ab?.arc && ab.arc[2] >> i & 1 ? '✓' : '–'}\u00a0/\u00a0${ab?.arc && ab.arc[4] >> i & 1 ? '✓' : '–'}`]))
			+ G.p('Em <b>Suas</b>, a primeira marca é a carta normal e a segunda, a invertida.') },
		{ id: 'cartas', icon: '🎴', name: 'Cartas do Baralho', html: () => G.lead('Cada vitória no Abismo com baú põe três cartas na mesa. Você fica com uma, e as outras duas voltam.')
			+ (c?.ab_rara && P.pr.bar ? G.table(['Nível do Abismo', 'Comum', 'Rara', 'Lendária', 'Proibida'], [['I a III', 0, 0, 0], ['IV a VII', 1, 0, 0], ['VIII e IX', 1, 1, 0], ['X', 1, 1, 1]].map(([n, r, l, x]) => [`<b>${n}</b>`, 'sempre', naMesa(r && c.ab_rara[0]), naMesa(l && c.ab_rara[1]), naMesa(x && c.ab_rara[2])]))
				+ G.p('É a chance de haver <b>ao menos uma</b> daquela raridade entre as três.')
				+ G.h('Quantas você já pegou') + G.facts(P.pr.bar.q.map(([n, t], i) => [`${n} de ${t}`, ['comuns', 'raras', 'lendárias', 'proibidas'][i]])) : espera)
			+ G.p('Tanto faz a dungeon: o baralho é o mesmo em todas, só o nível muda. Carta que você já pegou só volta a sair quando acabarem as novas.')
			+ G.p('Fechou sem escolher? O botão <b>Cartas</b>, na caixa do Abismo, guarda até oito vitórias.')
			+ G.note('Quer saber onde sai uma carta ou peça? Escreva o nome na busca desta janela.') },
		...(c?.ab_achado ? [{ id: 'achados', icon: '✨', name: 'Achados', html: () => G.lead('Encantamentos que o Encantador não faz. Caem prontos no Abismo.')
			+ G.table(['Nível do Abismo', ...ROMANOS], [['Chance por vitória com baú', ...c.ab_achado.map(x => pc(x / 10))]])
			+ G.p('O que sair vai <b>direto para Guardados</b>, no Encantador, e serve para toda a conta. Pôr na peça é de graça.')
			+ G.p(`Os <b>de peça</b> saem em qualquer nível. Os <b>de arma</b>, do ${ROMANOS[P.ACHADO_ARMA - 1]} em diante. Primeiro vêm os que você nunca achou.`)
			+ G.go('ach', 'Ver todos os Achados') }] : []),
		{ id: 'baus', icon: '🎁', name: 'Baús e chances', html: () => G.lead('Um baú por vitória, até o limite do dia e da semana de cada dungeon. Quantos faltam aparece ao lado dela.')
			+ (c ? G.table(['No baú', 'Normal', 'Difícil', 'Pesadelo e Abismo'], [
				['Material do ofício', ...c.mat], [it(SEAL), ...c.seal], ['Consumíveis', ...c.uso], ['Uma peça', ...[0, 1, 2].map(k => pc((c.eq0[k] + c.eq1[k] + c.eq2[k]) / 10))], ['Um visual', ...c.vis.map(n => pc(n / 10))],
				['Carta do Difícil', ...c.carta1.map(n => (n ? pc(n / 10) : 'não'))], ['Carta do Pesadelo', ...c.carta2.map(n => (n ? pc(n / 10) : 'não'))], ['Carta do próprio chefe', ...c.propria.map(n => (n ? pc(n / 10) : 'não'))], [it(CORACAO), 'não', 'não', `1, até ${c.coracao[0]} por dia`]]) : espera)
			+ G.p('O visual dá preferência aos que ainda não estão no seu Armário. Cada dungeon tem as peças e os visuais dela: veja na aba <b>Prêmios</b>.')
			+ G.p(`<b>Fechada hoje?</b> Um <b>${T.nome(PASSE)}</b> abre uma dungeon fora do dia. Sem baú sobrando, dá para entrar e treinar.`) + G.go('p', 'Ver os prêmios desta dungeon') },
		{ id: 'loja', icon: '🏪', name: 'Loja e baú da semana', html: () => G.cards([['🏪', 'Loja', `Paga com ${T.nome(SEAL)}, que sai em todo baú. Para comprar uma peça, vença antes a dungeon dela naquela dificuldade.`], ['🪟', 'Vitrine', `Toda segunda, cinco visuais que só a loja tem e três peças com desconto${c ? ` de ${c.oferta[0]}%` : ''}.`],
				['📦', 'Baú da semana', `Vença ${c ? c.semana[0] : 4} dungeons diferentes até domingo e escolha um prêmio. Vem junto um ${T.nome(PASSE)}.`], ['🎲', 'Loja ou baú?', 'A peça da loja vem sem afixos; a do baú, com. Carta não vende na loja.']])
			+ G.go('loja', 'Abrir a loja') + ' ' + G.go('sem', 'Ver o baú da semana') },
		{ id: 'provacoes', icon: '🛡️', name: 'Provações', html: () => G.lead('Uma luta para cada 4ª classe, sozinho, em cinco graus. O material só serve para as peças daquela classe.')
			+ (c ? G.table(['Grau', 'Marcas por baú', 'Com a mão', 'Carta da classe'], ['I', 'II', 'III', 'IV', 'V'].map((g, i) => [`<b>${g}</b>`, P.marcas(i, false), P.marcas(i, true), c.p_carta?.[i] ? pc(c.p_carta[i] / 10) : 'não']))
				+ G.p(`<b>Sem Auto Caça</b> ("com a mão") paga ${c.mao[0]}% a mais de Marcas, e o chefe tem ${c.mao_vida[0]}% da vida. Cada personagem abre ${c.p_dia[0]} baú por dia e ${c.p_sem[0]} por semana.`) : espera)
			+ G.p('Vencer um grau abre o seguinte. Na entrada, os buffs que os outros puseram em você saem; comida, poção e o que você mesmo refizer valem.') + G.p('As Marcas viram peça no Ferreiro, na faixa Provações.') },
		{ id: 'ranking', icon: '🏆', name: 'Ranking', html: () => G.lead('Toda vitória fica guardada com o grupo, o tempo e o dano de cada um.')
			+ G.p('A <b>nota</b> vai de C a S e junta três coisas: o tempo gasto, as quedas e as marcas que acertaram. As medalhas ao lado dizem o que foi especial na luta.')
			+ G.p('Grupo e solo contam separado. As Provações entram no solo, e cada nível do Abismo tem o seu recorde.') + G.go('rank', 'Abrir o ranking') },
		{ id: 'janela', icon: '⌨️', name: 'Tecla e atalhos', html: () => '<div class="dg-tecla"></div>'
			+ G.p('<b>Busca:</b> acha dungeon, chefe, peça, carta, visual e material, em todas as abas.') + G.p('<b>★</b> na linha põe a dungeon na aba de favoritas.') + G.p('<b>Prontas agora</b> mostra só as que você pode fazer neste momento.') },
	];
};
