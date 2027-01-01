/**
 * O "Como funciona" da Alquimia, por assunto (WinGuide). Os números saem da configuração do servidor (`cfg`) e do que você tem agora.
 * ctx() = { data, C, fame, name(id), map(m) }: respostas do "list" e do "fame" e a conta sobre a lista (podem ser null), nome do item e botão do mapa, já em HTML.
 * Fama e homúnculo: regras de skill.cpp (skill_produce_mix), homunculus.cpp e conf/battle/homunc.conf do rAthena.
 */
import * as G from 'UI/Components/UiTheme/WinGuide.js';
import { STARS, TECS } from './AlquimiaConta.js';
import { EFFECT, REAGENTS } from './AlquimiaDados.js';

const num = (n, d = 1) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: d });
const short = id => EFFECT[id].replace(/ por 60 min$/, '');

export const topics = ctx => {
	const { data, C, fame, name, map } = ctx(), cfg = { usar: 60, limite: 20, queda: 5, estrela: 10, falha: 1, recarga: 20, nivel: 200, npc: 1, longe: 260, ...data?.cfg };
	const lv = data?.al?.lv ?? 1, make = 100 - cfg.usar, next = TECS.find(t => t[0] > lv), wait = num(cfg.recarga / 10);
	const link = (id, extra) => [id, name(id), extra ?? short(id)], lvl = id => C?.recipes.find(r => r.nova && r.item === id)?.alq, at = id => link(id, `${lvl(id) ? `nível ${lvl(id)}<br>` : ''}${short(id)}`);
	return [
		{ id: 'inicio', icon: '🚀', name: 'Começo rápido', html: () => G.lead('A Alquimia transforma o que você caça em poções, revestimentos e buffs para caçar melhor. Quanto mais você <b>usa</b> o que faz, mais o seu nível sobe.')
			+ G.steps([['Escolha', 'Em <b>Próprias</b>, clique numa receita. O texto <b>Quando usar</b> diz para que ela serve.'], ['Junte', 'A aba <b>Onde caçar</b> mostra os mapas que dão o que falta e quantos abates.'], ['Faça', `${cfg.npc ? 'Fale com um <b>NPC alquimista</b>, escolha' : 'Escolha'} quantas vezes e clique em <b>Fazer</b>. A janela nunca compra nada.`], ['Use', 'Beba, passe, ou deixe o Auto Caça usar em <b>Usar na caçada…</b>']])
			+ (!cfg.npc ? '' : data?.npc?.on === 0 ? G.note('Este personagem faz alquimia em qualquer lugar, sem precisar do alquimista.') : G.note(`A janela abre de qualquer lugar, para planejar e ver onde caçar. Para fazer, fale com o alquimista e fique perto dele; se você se afastar, é só falar de novo. Com o <b>Biolo no nível ${cfg.longe}</b> do Legado, a conta inteira faz em qualquer lugar.`))
			+ G.h('Por onde começar') + G.items([at(59825), at(59826), at(59827)])
			+ G.h('Quem pode usar') + G.cards([['⚗', 'Alchemist e as classes acima', 'Sempre, e em qualquer lugar, sem o NPC. Nas receitas do jogo, valem as skills que o personagem aprendeu.'], ['📜', 'Qualquer personagem da conta', `Com o caminho do <b>Biolo no nível ${cfg.nivel}</b> do Legado. As skills de alquimia contam no máximo.`]]) },
		{ id: 'exp', icon: '📈', name: 'Nível e EXP', html: () => G.lead('O nível é da <b>conta</b>: todos os seus personagens sobem o mesmo. Vai de 1 a 100, abre receitas e dá uma técnica a cada 10 níveis.')
			+ G.facts([[`${make}%`, 'da EXP ao fazer'], [`${cfg.usar}%`, 'da EXP ao usar'], ['5×', 'na primeira vez de cada receita'], ['25%', 'nas receitas do jogo']])
			+ G.h('O que conta como usar') + G.p('Beber, passar o revestimento, gastar numa habilidade, o Auto Caça usar por você, ou virar ingrediente de outra receita. Só dá EXP o que a <b>sua conta</b> fez. Dez poções de cura valem uma receita.')
			+ (cfg.limite ? G.h('Feitos e sem usar') + G.p(`Com o equivalente a <b>${cfg.limite} receitas</b> paradas de um item, fazer mais dele não dá EXP. Usar abre lugar, e a conta cai sozinha ${cfg.queda} por dia. Usar sempre dá EXP. O botão <b>Com EXP</b> mostra quantas vezes ainda dão e já põe a quantidade; acima disso, a janela pergunta antes.`) + G.note('Fazer um pouco de cada receita e gastar rende mais do que encher a Kafra de uma só.', 'ok') : '')
			+ G.h('Suas técnicas') + G.p(`${next ? `Você está no nível <b>${lv}</b>. A próxima é <b>${next[1]}</b>, no ${next[0]}: ${next[2]}` : 'Você já tem todas as técnicas.'}`) + G.p(G.go('lv', 'Ver a aba Nível')) },
		{ id: 'cadeia', icon: '🔗', name: 'Receitas em cadeia', html: () => G.lead('A receita de baixo é ingrediente da de cima. O que sobra hoje serve para a melhor de amanhã.')
			+ G.h('Curar') + G.chain([at(59825), at(59832), at(59838), at(59842)])
			+ G.h('Não morrer') + G.chain([at(59827), at(59836), link(59840, `nível ${lvl(59840) ?? 76}<br>junta os três revestimentos`)]) + G.chain([at(59831), at(59837), link(59840, 'o mesmo Master Coat')])
			+ G.h('Caixas e drop') + G.chain([at(59830), at(59965), at(59966), at(59841)])
			+ G.h('MVP') + G.chain([at(59835), at(59839), link(59843, `nível ${lvl(59843) ?? 100}<br>a obra-prima, uma por dia`)])
			+ G.note('Com <b>Intermediários</b> ligado, a janela faz sozinha as receitas de baixo que faltam, na ordem certa.', 'ok') },
		{ id: 'chance', icon: '🎲', name: 'Acerto, falha e estrelas', html: () => G.lead(cfg.falha ? 'Toda receita própria pode falhar, mas a falha custa pouco e some conforme você evolui.' : 'Neste servidor, as receitas próprias <b>nunca falham</b>.')
			+ (cfg.falha ? G.facts([['80%', 'de acerto no nível da receita'], ['+2,5%', 'por nível seu acima dela'], ['+2%', 'por estrela'], ['+10%', 'técnica do nível 40']])
			+ G.h('Quando falha') + G.cards([['↩', 'Metade do material comum volta', 'A outra metade se perde.'], ['💎', 'O reagente raro nunca se perde', 'Nem o item que veio de outra receita.']]) : '')
			+ G.h('Estrelas da receita') + G.p('Repetir uma receita dá estrelas a ela, na conta toda.')
			+ G.table(['Estrelas', 'Vezes que deu certo', 'Acerto', 'Duração do efeito'], STARS.map((n, k) => ['★'.repeat(k + 1), n, `+${2 * (k + 1)}%`, `+${cfg.estrela * (k + 1)}%`]))
			+ G.note('A duração vale para poções de buff e revestimentos. Poção de cura não tem duração.') },
		{ id: 'raros', icon: '💎', name: 'Reagentes raros', html: () => G.lead('As receitas fortes pedem um reagente que cai de <b>qualquer monstro</b> do mapa: 1 em 400 abates. Bônus de drop aumentam essa chance.')
			+ G.table(['Reagente', 'Você tem', 'Mapas'], REAGENTS.map(([id, maps]) => [G.item(id, name(id)), C ? num(C.have(id), 0) : '—', maps.map(map).join(' ')]))
			+ G.note('Clique num mapa para abrir a ficha dele no Atlas. A falha nunca gasta reagente raro, e as técnicas do 30 e do 80 às vezes o poupam.', 'ok') },
		{ id: 'efeitos', icon: '🧪', name: 'Poções e revestimentos', html: () => G.lead('São três tipos, e cada um funciona de um jeito.')
			+ G.cards([['❤', 'Poção de cura', `Cura em <b>% do seu HP ou SP</b>, então cresce com você. Todas dividem a mesma recarga: ${wait} s entre uma e outra.`], ['🧪', 'Poção de buff', 'Dura 60 min e vale também para os <b>seus outros personagens no mapa</b> com o espaço livre.'], ['🛡', 'Revestimento', 'Dura 60 min e vale <b>só para quem passa</b>. Cada personagem usa o que combina com ele.']])
			+ G.h('Os espaços de buff') + G.p('São seis: quatro das comidas, um da <b>poção de buff</b> e um do <b>revestimento</b>. Um item por espaço, e todos somam entre si e com a gum. No alto da janela você vê o que está ativo e quanto falta. Usar outro item do mesmo espaço <b>troca</b> o efeito.')
			+ G.note('Morrer tira 5 min de cada efeito, não o efeito inteiro. Sair do jogo não tira nada.') },
		{ id: 'kafra', icon: '📦', name: 'Materiais, Kafra e fila', html: () => G.lead('Você não precisa tirar nada da Kafra antes: a janela conta e gasta direto das 20 páginas.')
			+ G.cards([['🏦', 'Usar a Kafra', 'Ligado, soma a Mochila com a Kafra. <b>Mochila primeiro</b> ou <b>Kafra primeiro</b> escolhe de onde o material sai.'], ['⛓', 'Intermediários', 'Faz antes o que falta e também é receita. A conta já inclui as falhas.'], ['📋', 'Fila', 'Várias receitas, uma depois da outra. Se uma parar por falta de material, passa para a próxima. Os kits do Twilight já vêm prontos.'], ['🎒', 'Mochila cheia', '<b>Depósito certo do item</b> segue as casas do Organizar Kafra. Também dá para fixar um depósito ou só parar.']])
			+ G.note('Só vai para a Kafra o que esta produção fez. O que já estava na sua mochila fica onde está, e a janela <b>nunca compra nada</b>.', 'ok') },
		{ id: 'bot', icon: '🏹', name: 'No Auto Caça', html: () => G.lead('Feito uma vez, o Auto Caça usa sozinho, para você e para o grupo.')
			+ G.steps([['Clique em Usar na caçada…', 'O botão fica no alto da receita. Também está no clique direito do item.'], ['Marque quem usa', 'Você e cada membro do grupo, separados.'], ['Deixe estoque na Kafra', 'Com <b>Repor da Kafra</b> ligado no Auto Caça, o bot busca mais quando acaba.']])
			+ G.table(['Tipo', 'Quando o bot usa', 'Quanto busca na Kafra'], [['Poção de cura', 'Quando o HP ou o SP cai abaixo do limite que está no Auto Caça', '100 por vez'], ['Poção de buff e revestimento', 'Quando o espaço está livre', 'O número que está no Auto Caça']])
			+ G.note('Twin Elixir e Philosopher Elixir o bot só bebe se você escolher. As outras ele prefere às poções comuns quando "qualquer compatível" está ligado.') },
		{ id: 'jogo', icon: '📖', name: 'Receitas do jogo', html: () => G.lead('A aba <b>Do jogo</b> tem tudo o que a Pharmacy, a Special, a Bionic e as outras skills já faziam, em lote.')
			+ G.cards([['🎯', 'Chance', 'É a mesma da skill: nível, INT, DEX e LUK. As técnicas e estrelas não mudam nada aqui.'], ['🏆', 'Fama', 'Conta igual à skill. O assunto <b>Fama e homúnculo</b> explica o ranking.'], ['📈', 'EXP', 'Dão 25% da EXP de uma receita própria. O Change Material não dá, porque troca um material por outro.'], ['⚔', 'Só na skill', 'Conversões que gastam arma ou escudo, para você escolher a peça.']])
 },
		{ id: 'fama', icon: '🥚', name: 'Fama e homúnculo', html: () => {
			const f = fame, tick = (ok, yes, no) => !f ? '…' : ok ? `<span class="ui-tag ok">${yes}</span>` : `<span class="ui-tag">${no}</span>`;
			return G.lead('São duas coisas à parte, só do Alchemist e das classes acima dele. <b>Nenhuma é preciso</b> para o nível, as poções ou os revestimentos.')
				+ G.h('O que é o homúnculo') + G.p('Uma criatura que luta ao seu lado, sobe de nível e tem skills próprias. Só acompanha o personagem que a criou.')
				+ G.table(['Este personagem', 'Situação'], [['É Alchemist, ou de uma classe acima', tick(f?.class, 'sim', 'não')], ['Aprendeu Call Homunculus', tick(f?.sk?.[243], 'sim', 'ainda não')], ['Tem Embryo na mochila', tick(f?.embryo, `${num(f?.embryo || 0, 0)}`, 'nenhum')], ['Já criou um homúnculo', tick(f?.owns, 'sim', 'ainda não')]])
				+ G.h('Como ter o primeiro') + G.steps([['Aprenda as skills', '<b>Bioethics</b> vem da quest do Kellasus, em Lighthalzen. Depois, ponha pontos em Vaporize e Call Homunculus.'], ['Compre três itens', `${name(7140)}, ${name(7141)} e ${name(7143)}, no Material Seller da guilda dos alquimistas.`], [`Faça um ${name(7142)}`, 'Aba <b>Do jogo</b>, família <b>Homúnculo</b>.'], ['Chame', 'Na aba <b>Fama e homúnculo</b>. O tipo sai por sorteio.']])
				+ G.p(`Onde comprar: ${map('alde_alche')} ${G.go('fame', 'Ver a aba Fama e homúnculo')}`)
				+ G.h('Os quatro tipos') + G.table(['Tipo', 'Jeito de lutar', 'Comida'], [['<b>Lif</b>', 'cura e apoio', G.item(537, name(537))], ['<b>Amistr</b>', 'aguenta dano', G.item(912, name(912))], ['<b>Filir</b>', 'ataque rápido', G.item(910, name(910))], ['<b>Vanilmirth</b>', 'magia', G.item(911, name(911))]])
				+ G.h('Cuidar dele') + G.cards([['🍖', 'Fome', 'Alimente com a fome entre <b>11 e 25</b>: é o que mais aumenta o carinho. Acima de 75, comer diminui. Na janela dele, <b>Auto Feeding</b> alimenta sozinho.'], ['💔', 'Não deixe zerar', 'Com a fome no zero, ele perde carinho sem parar. Se o carinho acabar, ele <b>vai embora para sempre</b>.'], ['💤', 'Descanso', `Ele descansa sozinho a cada 30 min. Chamar de novo gasta 1 ${name(7140)}.`], ['🏹', 'No Auto Caça', 'Com <b>Cuidar do homúnculo</b>, o bot chama, revive e o faz atacar o seu alvo.']])
				+ G.h('Ficar mais forte') + G.steps([['Evoluir', `Com o carinho em <b>leal</b>, use uma ${name(12040)}. No Auto Feeding, chegar lá leva perto de 200 horas com ele ativo.`], ['Virar Homúnculo S', 'Evoluído e no nível 99, um <b>Genetic</b> pode transformá-lo pela quest do Viorel.']])
				+ G.h('O que é a fama') + G.p('Um ranking dos <b>10 melhores alquimistas</b> do servidor. As poções comuns feitas por quem está nele saem com o nome dele e curam <b>50% a mais</b>. As poções em % não têm esse bônus.')
				+ G.table(['Condensed Potions seguidas, sem falhar', 'Pontos'], [['3ª', '1'], ['5ª', '3'], ['7ª', '10'], ['10ª', '50, e a contagem recomeça']])
				+ G.note('Uma falha zera a sequência. Só contam a Red, a Yellow e a White.');
		} },
	];
};
