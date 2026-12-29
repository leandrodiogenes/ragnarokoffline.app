/**
 * O "Como funciona" da Cozinha, por assunto (WinGuide). Os números saem da configuração do servidor (`cfg`) e do que você tem agora.
 * ctx() = { data, C, name(id), map(m) }: resposta do "list", conta sobre ela (podem ser null), nome do item e botão do mapa, já em HTML.
 */
import * as G from 'UI/Components/UiTheme/WinGuide.js';
import { STARS, TECS } from './CozinhaConta.js';
import { EFFECT, SPICES } from './CozinhaDados.js';

const num = (n, d = 1) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: d });
const short = id => EFFECT[id].replace(/ por 60 min$/, '');

export const topics = ctx => {
	const { data, C, name, map } = ctx(), cfg = { usar: 60, limite: 20, queda: 5, estrela: 10, morte: 5, queima: 1, capricho: 100, pedidos: 1, ponto_bom: 80, ponto_perf: 150, ponto_lote: 20, npc: 1, ...data?.cfg };
	const lv = data?.lv ?? 1, make = 100 - cfg.usar, next = TECS.find(t => t[0] > lv), cap = n => num(n * cfg.capricho / 100);
	const at = id => { const n = C?.recipes.find(r => r.item === id)?.level; return [id, name(id), `${n ? `nível ${n}<br>` : ''}${short(id)}`]; };
	return [
		{ id: 'inicio', icon: '🚀', name: 'Começo rápido', html: () => G.lead('A Cozinha transforma o que você caça em pratos que ajudam a caçar. <b>Qualquer classe</b> cozinha, e o nível sobe principalmente quando você <b>come</b> o que fez.')
			+ G.steps([['Escolha', 'Em <b>Pratos</b>, clique numa receita e veja o efeito.'], ['Junte', 'A aba <b>Onde caçar</b> mostra os mapas que dão o que falta e quantos abates.'], ['Cozinhe', `${cfg.npc ? 'Fale com um <b>NPC cozinheiro</b>, escolha' : 'Escolha'} quantos e clique em <b>Cozinhar</b>. A janela nunca compra nada.`], ['Coma', 'Use da mochila, ou deixe o Auto Caça comer em <b>Usar na caçada…</b>']])
			+ (cfg.npc ? G.note('A janela abre de qualquer lugar, para planejar e ver onde caçar. Para cozinhar, fale com o cozinheiro e fique perto dele; se você se afastar, é só falar de novo.') : '')
			+ G.h('Por onde começar') + G.items([at(59801), at(59802), at(59803)])
			+ G.note('Um prato principal por personagem. Para quem morre, Turtle Broth; para quem está subindo de nível, Hunter Skewer.', 'ok') },
		{ id: 'exp', icon: '📈', name: 'Nível e EXP', html: () => G.lead('O nível é da <b>conta</b>: todos os seus personagens sobem o mesmo. Vai de 1 a 100, abre pratos e dá uma técnica a cada 10 níveis.')
			+ G.facts([[`${make}%`, 'da EXP ao fazer'], [`${cfg.usar}%`, 'da EXP ao usar'], ['5×', 'na primeira vez de cada prato'], ['25%', 'nos Clássicos']])
			+ G.h('O que conta como usar') + G.p('Comer, beber, o Auto Caça comer por você, ou o prato virar ingrediente de outro. Só dá EXP o que a <b>sua conta</b> fez.')
			+ (cfg.limite ? G.h('Feitos e sem usar') + G.p(`Com <b>${cfg.limite}</b> de um prato parados, fazer mais dele não dá EXP. Usar abre lugar, e a conta cai sozinha ${cfg.queda} por dia. Usar sempre dá EXP. O botão <b>Com EXP</b> mostra quantas vezes ainda dão e já põe a quantidade; acima disso, a janela pergunta antes.`) : '')
			+ (cfg.pedidos ? G.h('Pedidos do dia') + G.p('São três por dia, entre as receitas que você já abriu. Cada um dá EXP extra, e entregar os três dá um bônus. Você pode trocar três pedidos por dia.') + G.p(G.go('ped', 'Ver os pedidos de hoje')) : '')
			+ G.h('Suas técnicas') + G.p(`${next ? `Você está no nível <b>${lv}</b>. A próxima é <b>${next[1]}</b>, no ${next[0]}: ${next[2]}` : 'Você já tem todas as técnicas.'}`) + G.p(G.go('lv', 'Ver a aba Nível')) },
		{ id: 'cadeia', icon: '🔗', name: 'Pratos em cadeia', html: () => G.lead('O prato de baixo é ingrediente do de cima, e cada degrau pede loot de outros mapas. O que sobra hoje serve para o melhor de amanhã.')
			+ G.h('Aguentar o mapa') + G.chain([at(59802), at(59810), at(59950), at(59956)])
			+ G.h('Recuperar a cada abate') + G.chain([at(59806), at(59812), at(59955)])
			+ G.h('Andar mais rápido') + G.chain([at(59808), at(59815), at(59816)])
			+ G.h('EXP e drop') + G.chain([at(59805), at(59811), at(59961)]) + G.chain([at(59807), at(59813), at(59962)])
			+ G.h('A mesa completa') + G.p(`No nível 100, o <b>${name(59964)}</b> junta oito pratos e uma ${name(59841)}, da Alquimia. É um por dia e serve o grupo inteiro no mapa.`)
			+ G.note('Com <b>Intermediários</b> ligado, a janela faz sozinha os pratos de baixo que faltam, na ordem certa.', 'ok') },
		{ id: 'chance', icon: '🎲', name: 'Queimar e caprichar', html: () => G.lead('Cada prato pode queimar, sair normal ou sair <b>caprichado</b>.')
			+ G.table(['', 'No nível do prato', 'Por nível acima', 'Por estrela'], [['<b>Dar certo</b>', cfg.queima ? '75%' : '100%', cfg.queima ? '+2,5%' : '—', cfg.queima ? '+2%' : '—'], ['<b>Caprichar</b>', `${cap(5)}%`, `+${cap(.3)}% (até ${cap(15)}%)`, `+${cap(1)}%`]])
			+ G.cards([...(cfg.queima ? [['🔥', 'Queimou', 'Gasta os ingredientes e dá 25% da EXP. Do nível 10 em diante, metade volta.']] : []), ['✨', 'Caprichou', 'Sai em dobro. Nos Clássicos, sai o prato melhor: o +4 de Força pode sair +5.']])
			+ G.h('Estrelas do prato') + G.p('Repetir um prato dá estrelas a ele, na conta toda. Elas também alongam o efeito dos pratos com espaço próprio.')
			+ G.table(['Estrelas', 'Pratos que deram certo', 'Dar certo', 'Caprichar', 'Duração'], STARS.map((n, k) => ['★'.repeat(k + 1), n, `+${2 * (k + 1)}%`, `+${cap(k + 1)}%`, `+${cfg.estrela * (k + 1)}%`])) },
		{ id: 'ponto', icon: '⏱', name: 'No ponto', html: () => G.lead(`Quer caprichar mais? <b>No ponto</b> cozinha até ${cfg.ponto_lote} por vez e pede para você tirar do fogo na hora certa.`)
			+ G.steps([['Clique em No ponto', 'O ponteiro começa a ir e voltar sobre a barra.'], ['Espere a faixa', 'A faixa verde é o ponto bom. O centro dela, dourado, é o perfeito.'], ['Tirar do fogo!', 'Clique quando o ponteiro estiver em cima.']])
			+ G.table(['Resultado', 'Capricho', 'EXP ao fazer'], [['<b>Perfeito</b>', `+${num(cfg.ponto_perf / 10)}%`, '+25%'], ['<b>Bom</b>', `+${num(cfg.ponto_bom / 10)}%`, '+10%'], ['Errou', 'igual', 'igual']])
			+ G.note('Errar não custa nada: o prato sai como sairia no botão Cozinhar. Pratos de nível alto têm o ponteiro mais rápido.', 'ok') },
		{ id: 'espacos', icon: '🍽', name: 'Espaços de buff', html: () => G.lead('Cada comida ou poção própria ocupa um espaço e dura 60 min. São seis, e <b>todos somam</b> entre si e com a gum.')
			+ G.table(['Espaço', 'Para que serve', 'Vale para'], [['<b>Prato principal</b>', 'proteção, recuperar a cada abate, dano', 'só quem come'], ['<b>Bebida</b>', 'SP, velocidade de ataque, pós-conjuração', 'seus personagens no mapa'], ['<b>Sobremesa</b>', 'EXP e drop', 'seus personagens no mapa'], ['<b>Lanche</b>', 'movimento e recuperação', 'seus personagens no mapa'], ['<b>Poção</b> (Alquimia)', 'EXP, caixas raras, prêmio de MVP', 'seus personagens no mapa'], ['<b>Revestimento</b> (Alquimia)', 'não morrer', 'só quem passa']])
			+ G.p('Os que valem para todos só entram em quem está com o espaço <b>livre</b>: nunca trocam o que o outro personagem comeu. Usar outro item no seu próprio espaço troca o efeito.')
			+ G.p('Os seis espaços ficam também na barra de buffs, à direita da tela. Clique num deles para usar o que serve ali, da <b>mochila</b> ou direto da <b>Kafra</b>.')
			+ G.note(cfg.morte ? `Morrer tira ${cfg.morte} min de cada efeito, não o efeito inteiro. Sair do jogo não tira nada.` : 'Nem morrer nem sair do jogo tira o efeito.') },
		{ id: 'temperos', icon: '🌶', name: 'Temperos raros', html: () => G.lead('Os pratos fortes pedem um tempero que cai de <b>qualquer monstro</b> do mapa: 1 em 400 abates. Bônus de drop aumentam essa chance.')
			+ G.table(['Tempero', 'Você tem', 'Mapas'], SPICES.map(([id, maps]) => [G.item(id, name(id)), C ? num(C.have(id), 0) : '—', maps.map(map).join(' ')]))
			+ G.note('Clique num mapa para abrir a ficha dele no Atlas.') },
		{ id: 'kafra', icon: '📦', name: 'Ingredientes, Kafra e fila', html: () => G.lead('Você não precisa tirar nada da Kafra antes: a janela conta e gasta direto das 20 páginas.')
			+ G.cards([['🏦', 'Usar a Kafra', 'Ligado, soma a Mochila com a Kafra. <b>Mochila primeiro</b> ou <b>Kafra primeiro</b> escolhe de onde o ingrediente sai.'], ['⛓', 'Intermediários', 'Faz antes o prato que falta, como os seis de um banquete.'], ['📋', 'Fila', 'Vários pratos, um depois do outro. Se um parar por falta de ingrediente, passa para o próximo.'], ['🎒', 'Mochila cheia', '<b>Depósito certo do item</b> segue as casas do Organizar Kafra. Também dá para fixar um depósito ou só parar.']])
			+ G.note('Só vai para a Kafra o que esta produção fez, e a janela <b>nunca compra nada</b>.', 'ok') },
		{ id: 'bot', icon: '🏹', name: 'No Auto Caça', html: () => G.lead('Feito uma vez, o Auto Caça come sozinho, para você e para o grupo.')
			+ G.steps([['Clique em Usar na caçada…', 'O botão fica no alto da receita. Também está no clique direito do item.'], ['Marque quem come', 'Você e cada membro do grupo, separados.'], ['Deixe estoque na Kafra', 'Com <b>Repor da Kafra</b> ligado no Auto Caça, o bot busca mais quando acaba.']])
			+ G.p('O bot só come com o espaço livre: nunca gasta por cima do que você já comeu. No Campo de Treino ele guarda essas comidas.')
			+ G.note('Bebida, sobremesa e lanche servem todos os seus personagens no mapa. Marcar <b>um só</b> já basta para esses três.', 'ok') },
		{ id: 'classicos', icon: '📖', name: 'Clássicos', html: () => G.lead('A aba <b>Clássicos</b> tem os pratos do jogo: os de atributo (+1 a +10), petiscos, banquetes e obras do chef.')
			+ G.cards([['💪', 'Valem como sempre', 'O efeito é o do jogo, e as suas estrelas continuam lá.'], ['📈', '25% da EXP', 'Para subir de nível, os Pratos rendem mais.'], ['🔗', 'Viram ingrediente', 'Alguns entram nos Pratos dos níveis 24 a 44. É um bom destino para os que estão na Kafra.'], ['☠', 'Morrer tira', 'Os Clássicos não ocupam os espaços de buff: o efeito some quando você morre, como no jogo.']]) },
	];
};
