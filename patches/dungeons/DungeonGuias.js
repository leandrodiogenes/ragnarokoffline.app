/**
 * Guias das instâncias (épico 86), pelo id da instância. Só entra aqui guia lido inteiro do script do servidor: sem guia, a janela mostra "Guia ainda não escrito".
 *
 * { frase, art: ilustração de illust/ na capa, historia: [parágrafos], antes: [[tom ok|info, texto, detalhe]] a mais em "Para entrar",
 *   mapas: [[mapa, nome, células do lado, x, y, lado do pedaço mostrado, sobra embaixo, sobra à esquerda]]: com só os 3 primeiros, o mapa inteiro (se não for quadrado, x e y são as sobras com sinal de menos). A sobra é para mapa que não é
 *     quadrado (a imagem é: metade da diferença entre largura e altura, do lado mais curto),
 *   etapas: [{ t: título, d: o que fazer, dica, m: índice do mapa, boss: true, p: [[x, y, rótulo, 'go' passagem | 'npc' | 'mob' | 'boss' | 'loot', rótulo: r à esquerda, l à direita, u em cima, d embaixo; sem isso, escolhe sozinho]] }],
 *   chefes: { monstro: { papel, resumo, fases: [% de HP], golpes: [[nome, o que ele faz, o que você faz, 2 pode matar | 1 atrapalha | 0 ajuda]] } }, na ordem em que aparecem,
 *   premios: [[título, [[item, de quem vem]]]], troca: [título, texto, [itens]] }
 */
// Pares que usam o mesmo lugar: o que é igual nas duas versões fica aqui e cada uma troca só o que muda.
const JARDIM = {   // npc/re/instances/WaterGarden.txt e quests_17_2.txt (Seihyu)
	historia: [
		'Nos fundos da mansão de Varmundt há um jardim que só se alcança de barco. Bonecas jardineiras cuidam dele há séculos, repetindo as últimas ordens que receberam.',
		'Depois que intrusos passaram por ali, as Papillas, borboletas que vivem nas flores, ficaram agressivas. Elas trocam as pessoas de lugar e soltam magia nos canteiros.',
		'No jardim mais fundo vive a flor que comanda todas. Seihyu precisa que alguém segure essa flor para as jardineiras fazerem o resto.'
	],
	antes: [['warn', 'Fale com Seihyu antes de embarcar', 'Fica ao lado do Harad (ba_maison 239,47). Sem a missão do dia, o chefe cai e você não ganha nada.'], ['info', 'A espera vale para as duas versões', 'É uma viagem por dia: escolha a normal ou a difícil.']],
	mapas: [['1@ghg', 'O cais', 400, 18, 46, 84, 20], ['1@ghg', '1º jardim', 400, 203, 38, 72, 20], ['1@ghg', '2º jardim', 400, 302, 62, 48, 20], ['1@ghg', 'O roseiral', 400, 227, 102, 122, 20], ['1@ghg', 'O labirinto', 400, 252, 216, 98, 20], ['1@ghg', 'O jardim da flor', 400, 146, 248, 78, 20]],
	troca: ['Para que serve o Barmil Ticket', 'Na mansão (ba_in01 87,380), 90 viram um módulo automático sorteado. Ao lado, Yeoncheong troca armadura Illusion +9 por Automatic, por 900.', [1000103]]
};
const jardim = (n1, n2, n3, flor, trilha) => [
	{ t: 'Embarque no cais', m: 0, p: [[64, 69, 'Você chega', 'go', 'r'], [75, 69, 'Portal', 'go', 'l']],
		d: 'O líder fala com Harad e cria a versão que quiser. Depois, cada um escolhe "Garden Entrance" e a mesma versão.',
		dica: 'Quem embarca primeiro é o líder: o portal de dentro só funciona depois que ele chega. Não troque de líder, porque isso cancela a dungeon.' },
	{ t: '1º jardim: a troca de lugar', m: 1, p: [[208, 57, 'Você chega', 'go', 'd'], [216, 58, 'Jardineira', 'npc', 'u'], [240, 73, 'Meteoros', 'mob'], [269, 68, 'Portal', 'go']],
		d: `Fale com a jardineira para começar. São ${n1} inimigos, e o portal abre quando sobra 1. A cada 24 segundos, as Papillas levam todos para um ponto sorteado do jardim.`,
		dica: 'Quatro segundos depois da troca, chovem meteoros exatamente ali. Foi levado? Ande umas 8 células para qualquer lado.' },
	{ t: '2º jardim: as cores', m: 2, p: [[311, 67, 'Você chega', 'go'], [316, 69, 'Jardineira', 'npc', 'u'], [333, 80, 'Papillas', 'mob'], [343, 97, 'Portal', 'go']],
		d: `Fale com a jardineira. São ${n2} inimigos e, a cada 27 segundos, 3 Papillas imóveis pousam e atacam 5 segundos depois.`,
		dica: 'A vermelha solta magia em cruz e a azul em X, até 20 células. Fique na diagonal da vermelha e ao lado da azul.' },
	{ t: 'O roseiral', m: 3, p: [[343, 139, 'Você chega', 'go'], [231, 162, 'Dê a volta', 'go'], [285, 149, 'Emboscadas', 'mob', 'd'], [344, 173, 'Higel', 'npc', 'u'], [343, 184, 'Portal', 'go', 'r']],
		d: `Siga para oeste, dê a volta no fim e retorne pelo outro lado até Higel. No caminho, 9 trechos soltam ${n3} inimigos cada. Fale com Higel e espere 5 segundos.`,
		dica: 'Não precisa matar ninguém aqui: dá para correr até o fim. Não passe invisível pela primeira jardineira, ou Higel não abre o portal.' },
	{ t: 'O labirinto', m: 4, p: [[278, 241, 'Papilla vermelha', 'boss', 'd'], [278, 301, 'Papilla azul', 'boss', 'u'], [265, 309, 'Portal', 'go', 'd']],
		d: 'Você cai num de quatro pontos sorteados. Mate as duas Papillas grandes, no fundo do lado oeste, uma embaixo e outra em cima. Só elas contam.',
		dica: 'Pegou com Seihyu a missão da jardineira sumida? Ela está num de quatro cantos do labirinto e dá um biscoito que vale mais 4 Barmil Tickets.' },
	{ t: `Chefe: ${flor}`, m: 5, boss: true, p: [[189, 287, 'Você chega', 'go'], [180, 288, 'Chefe', 'boss', 'r'], [186, 294, 'Azul', 'npc', 'u'], [179, 280, 'Vermelho', 'loot', 'd']],
		d: `Fale com a jardineira e o chefe nasce no centro${trilha}. A cada ciclo de 33 segundos, aparecem uma Papilla vermelha e uma azul, e dois pilares de luz com as mesmas cores.`,
		dica: 'Puxe cada Papilla até o pilar da cor dela e ela morre na hora. Aos 15 segundos, os pilares somem e todos perdem metade do HP: esteja curado antes.' },
	{ t: 'Volte a Seihyu', m: 5, p: [[187, 287, 'Jardineira', 'npc']],
		d: 'Fale com a jardineira que aparece no centro para sair e entregue a missão a Seihyu, no cais.',
		dica: 'O prêmio é ela quem dá, a cada pessoa que pegou a missão antes de entrar.' }
];
const papilas = [
	['Metade do HP', 'Aos 15 segundos de cada ciclo, todos vão para o centro e perdem 50% do HP máximo. Nunca mata sozinho.', 'Cure antes e logo depois: com metade do HP, o golpe seguinte é que mata.', 2],
	['Névoa na borda', 'Um segundo depois, todos são jogados para a mesma borda do jardim, e em 2 segundos sai veneno dali por 10.', 'Caiu na borda, volte andando para o centro na hora.', 1],
	['As duas Papillas', 'Uma vermelha e uma azul entram a cada ciclo.', 'Leve cada uma ao pilar da cor dela, ou elas vão se juntando.', 0]
];
const SEGURANCA = {   // npc/re/instances/HiddenGarden.txt
	historia: [
		'Atrás do jardim da mansão fica o laboratório que Varmundt escondeu. Três inteligências artificiais, as Red Peppers, guardam as pesquisas dele: Sigma, Kappa e Lambda.',
		'Varmundt sumiu há mais de um milhão de horas. Se as três concordarem, o laboratório fecha e tudo se apaga. Sigma é a única que ainda quer esperar por ele.',
		'As outras duas aceitam conversar, mas do jeito delas: usando você para testar a segurança.'
	],
	antes: [['info', 'A espera vale para as duas áreas', 'É uma entrada por dia: escolha a 1 ou a 2.']],
	troca: ['Para que serve o que sai daqui', 'Na mansão (ba_in01 87,380), 90 Barmil Tickets viram um módulo automático sorteado. A Epic Module Box dá um módulo épico ou Magical Soapstones.', [1000103, 1000104, 100161]]
};
const seguranca = (total, nome, sala, x, y, saida, cantos) => [
	{ t: 'Passe pela porta', m: 0, p: [sala ? [59, 214, 'Você chega', 'go'] : [45, 208, 'Você chega', 'go']],
		d: 'O líder fala com o Flower Garden Manager, escolhe "Identity Authentication" e a área. Depois, cada um escolhe "Enter Zone".',
		dica: 'Lá dentro, Lambda fala por uns 30 segundos antes de soltar os guardas. Use esse tempo para as bênçãos.' },
	{ t: '1º canteiro', m: 0, p: [[57, 193, 'Guardas', 'mob', 'd'], [80, 196, 'Portal', 'go', 'u']], d: `Mate os ${total[0]} guardas. Depois do último, são 6 segundos de conversa até o portal abrir.`,
		dica: 'Aqui não sobra resto: precisa cair todo mundo. Se o portal não abrir, procure quem ficou no canto.' },
	{ t: '2º canteiro', m: 1, p: [[101, 233, 'Você chega', 'go'], [140, 204, 'Guardas', 'mob'], [174, 229, 'Portal', 'go', 'u']], d: `São ${total[1]} guardas em três grupos: na chegada, no sul e perto do portal.`, dica: 'Só quem passa pelo portal solta os próximos. Espere o grupo se juntar antes de entrar.' },
	{ t: '3º canteiro', m: 2, p: [[197, 200, 'Você chega', 'go'], [210, 212, 'Guardas', 'mob'], [254, 212, 'Portal', 'go', 'r']], d: `São ${total[2]} guardas: no norte, no sul e junto do portal.`, dica: 'As plantas são dos tipos Earth e Poison, e as bonecas são Neutral: Fire serve contra quase tudo.' },
	{ t: '4º canteiro', m: 3, p: [[276, 213, 'Você chega', 'go', 'd'], [283, 233, 'Guardas', 'mob'], [297, 264, 'Portal', 'go']], d: `O maior, com ${total[3]} guardas espalhados. O portal fica no alto.`, dica: 'Limpe de baixo para cima, para terminar perto do portal.' },
	{ t: `Chefe: ${nome}`, m: 4, boss: true, p: [[x, y, nome, 'boss', 'd'], ...cantos.map(([a, b]) => [a, b, 'Parte', 'mob', a > x + 5 ? 'l' : 'r']), [sala ? 250 : 151, 80, 'Você chega', 'go', 'd']],
		d: 'O líder clica nela e espera 15 segundos. Ela começa com um escudo que corta 99% do dano, ligado a quatro Guardian Parts nos cantos da sala.',
		dica: 'Quebre as quatro primeiro: têm 20 de HP e perdem 1 por acerto. Você tem 40 segundos; o que sobrar vira escudo que fica até a próxima leva.' },
	{ t: 'Fale com Sigma', m: 5, p: [[94, 79, 'Você chega', 'go'], [85, 77, 'Sigma', 'npc']], d: `Passe pelo portal que abre na sala do chefe, em ${saida}. Cada pessoa fala com Sigma para receber o prêmio.`, dica: 'Fale de novo para sair. Quem for embora antes fica sem o prêmio.' }
];
const escudo = [
	['Escudo das Guardian Parts', 'No começo e ao passar de 80%, 60%, 40% e 20% de HP. Com 4 partes corta 99% do dano; com 3, 70%; com 2, 50%; com 1, 30%.', 'Um em cada canto e golpe rápido: 20 acertos quebram uma. Sem nenhuma, o escudo some.', 1],
	['Prazo de 40 segundos', 'Passado o prazo, as partes somem e o escudo que sobrou não sai mais, até a próxima leva.', 'Se sobrar escudo, bata mesmo assim até o próximo degrau de HP: a leva nova dá outra chance.', 1]
];
const VILA = {   // npc/re/instances/VillaofDeception.txt
	historia: [
		'Aira chegou à vila dos Gray Wolves, mas algo voltou a viver na mansão que ela deixou para trás. Uma voz convida os visitantes para jantar e passear no jardim.',
		'Os corredores estão cheios de guardas e de ceifadores que não param de andar. Schulang, a pesquisadora, já não sabe mais em qual lado está.',
		'No salão do lustre, espera o que restou da deusa Freyja: um corpo torto que ainda quer brincar.'
	],
	antes: [['warn', 'Precisa de duas pessoas com a tela aberta', 'Na 1ª etapa, dois NPCs distantes têm de ser clicados com menos de 3 segundos entre eles. Membro do grupo sem client não clica.'], ['info', 'A espera vale para as duas versões', 'É uma entrada por dia: escolha a normal ou a avançada.']],
	mapas: [['1@advs', 'O corredor dos ceifadores', 380, 34, 10, 180, 0, 70], ['1@advs', 'O salão do jantar', 380, 69, 100, 110, 0, 70], ['1@advs', 'O jardim da gravidade', 380, 86, 204, 76, 0, 70], ['1@advs', 'O laboratório', 380, 101, 266, 46, 0, 70], ['1@advs', 'O salão do lustre', 380, 96, 308, 56, 0, 70]],
	troca: ['Para que serve o Amethyst Fragment', 'Emmet, em wolfvill 164,137, troca 350 por uma peça Gray Wolf. A Villa Basement Key é o passe da versão avançada, gasto ao criar a dungeon.', [1000405, 450177, 450178, 1000471]]
};
const vila = (alma, jantar, jardim, chao, circulos, quando, comida) => [
	{ t: 'As duas almas', m: 0, p: [[111, 19, 'Você chega', 'go'], [95, 94, 'Ceifadores', 'mob', 'u'], [152, 94, 'Ceifadores', 'mob', 'u'], [67, 182, 'Alma', 'npc', 'u'], [180, 182, 'Alma', 'npc', 'u']],
		d: `Suba até o corredor e divida o grupo: um vai pela esquerda, outro pela direita. No fim de cada lado há uma alma. Falem com as duas ao mesmo tempo e escolham "Do it"; o portal abre no corredor de baixo.`,
		dica: `Os ${alma} guardas não precisam morrer. Os ceifadores vão e voltam entre o alto e o baixo do corredor, e encostar num tira 50% do HP: passe quando ele estiver do outro lado.` },
	{ t: 'O jantar', m: 1, p: [[124, 101, 'Portal', 'go', 'd'], [101, 159, 'Comida', 'loot', 'r'], [101, 125, 'Comida', 'loot', 'r'], [147, 162, 'Comida', 'loot', 'l'], [147, 122, 'Comida', 'loot', 'l'], [124, 205, 'Portal', 'go', 'd']],
		d: `Mate os ${jantar} inimigos do salão e do corredor norte: aqui precisa ser todos. Antes de acabar, comam das mesas: cada 2 pratos tiram 1 mancha do chão da próxima sala.`,
		dica: `São ${chao} manchas e o mínimo é 3, o que pede ${comida} pratos. Cada prato leva 4 segundos e dá um status ruim por 30: imunidade ajuda, e não é obrigatório comer tudo.` },
	{ t: 'O jardim da gravidade', m: 2, p: [[124, 211, 'Você chega', 'go'], [101, 235, 'ou aqui', 'go', 'd'], [155, 233, 'ou aqui', 'go', 'd'], [124, 234, 'Manchas', 'mob'], [124, 266, 'Portal', 'go', 'd']],
		d: `Mate os ${jardim} inimigos no meio das manchas. Elas mudam de lugar a cada 10 segundos e podem prender na gravidade quem está a até 9 células.`,
		dica: 'Quem é pego perde 30% do HP máximo por segundo, por 3 segundos. Entre com HP cheio e cura à mão, e não fique parado ao lado de uma mancha.' },
	{ t: 'Chefe: Schulang', m: 3, boss: true, p: [[124, 277, 'Você chega', 'go'], [124, 292, 'Schulang', 'boss'], [124, 307, 'Portal', 'go', 'd']],
		d: 'O líder clica nela e a luta começa. Raios caem em cinco colunas, de baixo para cima, sem parar.',
		dica: 'A cada 3 segundos, uma das cinco colunas fica livre. Olhe a primeira linha de raios e vá para a coluna que ficou vazia.' },
	{ t: 'Chefe final: Twisted God Freyja', m: 4, boss: true, p: [[124, 319, 'Você chega', 'go'], [124, 344, 'Freyja', 'boss'], [124, 358, 'Lustre', 'npc', 'u'], [108, 358, 'Pedra', 'loot'], [101, 351, 'Pedra', 'loot', 'd'], [139, 358, 'Pedra', 'loot', 'r'], [145, 351, 'Pedra', 'loot', 'd']],
		d: `O líder clica no lustre, no fundo do salão. Ela recebe mais dano perto dele. ${quando} depois, ${circulos} círculos começam a andar pela sala.`,
		dica: 'Encostar num círculo joga você de volta ao corredor do começo, e é preciso refazer o caminho todo. Quem está com o dano fica no lustre; outro cuida das pedras.' },
	{ t: 'O prêmio no lustre', m: 4, p: [[123, 358, 'Luz', 'loot', 'd']], d: 'Cada pessoa clica na luz que aparece no lugar do lustre. Clique de novo para sair.', dica: 'Confira a bolsa antes: com ela cheia, a luz não entrega nada e você tem de clicar outra vez.' }
];
const schulang = [
	['As cinco colunas', 'A cada 3 segundos, raios varrem 4 das 5 colunas em volta dela, de baixo para cima.', 'Ande para a coluna livre. A posição é a dela no começo de cada volta: prenda ela num lugar só.', 2],
	['Wide Petrify e Wide Confusion', 'Petrifica ou confunde quem está a até 8 células.', 'Imunidade às duas, senão você não sai da coluna.', 2],
	['Abaixo de 70%', 'Passa a soltar Lord of Vermilion quando persegue alguém.', 'Fique perto dela em vez de fugir.', 1],
	['Abaixo de 50%', 'Muda o elemento dos ataques para Wind, Holy ou Ghost.', 'A sua proteção de elemento pode deixar de servir.', 1]
];
const freyja = [
	['O lustre', 'Colada no lustre, ela corta só 10% do dano. A cada 2 células de distância, corta mais 10%; a 18 células, 99%.', 'Lute com ela encostada no lustre. É o que mais muda a duração da luta.', 0],
	['Círculos', 'Andam sem rumo pela sala. Encostar tira 10% do HP e joga você de volta ao começo da dungeon.', 'Use uma das pedras: custa de 2% a 20% do HP e do SP, prende você por até 10 segundos e para os círculos por 10.', 2],
	['Hell\'s Judgement', 'Golpe em 14 células em volta, com meio segundo de conjuração. Pode amaldiçoar.', 'Não há tempo de sair: mantenha o HP cheio.', 2],
	['Earthquake', 'Tremor em volta dela, a cada 30 segundos.', 'Proteção contra dano Neutral e HP cheio.', 2],
	['Status em área', 'Petrifica, confunde e amaldiçoa todos por perto.', 'Imunidade para quem cura e para quem cuida das pedras.', 1]
];

// Guias: Mistwood Maze, Culvert, Octopus Cave, Bangungot Hospital 2F, Buwaya Cave, Bakonawa Lake, Infinite Space e Sara's Memories (#1422)

const COELACANTH_FACIL = [
	['Frost Diver e Frost Nova', 'Congela você de longe e quem está a até 3 células dele.', 'Imunidade a congelamento resolve os dois.', 1],
	['Jupitel e Water Ball', 'Jupitel no nível 28 e Water Ball no nível 10, várias vezes na luta.', 'Resistência a Wind e a Water ajuda quem fica na frente.', 1],
	['Wide Bleeding', 'Faz sangrar quem está a até 8 células.', 'Leve algo que cure sangramento.', 1],
	['Kukres', 'Chama reforços de 160 mil de HP sempre que tem poucos ao lado.', 'Bata no chefe. Se ele cair, a luta acabou, com ou sem Kukres.', 1]
];
const COELACANTH_DIFICIL = [
	['Wide Freeze', 'Abaixo de 80%, congela todos em 14 células a cada 30 segundos.', 'Entre com imunidade a congelamento. É o que derruba o grupo.', 2],
	['Dispell', 'Tira as bênçãos do alvo a cada 15 segundos.', 'Guarde as bênçãos caras e refaça só o que faz falta.', 1],
	['Armor Break', 'Quebra a armadura de quem apanha de perto.', 'Use armadura que não quebra ou o Full Chemical Protection.', 1],
	['Strouf', 'Chama Strouf de 400 mil de HP, e eles curam o chefe quando ele está abaixo de 70%.', 'Se a vida dele voltar a subir, derrube os Strouf primeiro.', 1],
	['Fúria final', 'Abaixo de 30% ele acelera, e abaixo de 20% bate mais forte.', 'Guarde a cura e o dano para o fim.', 2]
];
const MALAYA_TROCA = 'Bayani, o ferreiro de ma_fild01 158,243, troca 20 e uma peça de Malaya +9 vestida por outra com slot, de volta a +0. O Tattooist (172,223) faz a tattoo com 10, 1 Doll e 1 Spirit, só no Pintados Festival.';

// Airship Assault: as duas versões são o mesmo lugar e o mesmo caminho; só o Captain Ferlock muda.
const DIRIGIVEL = {   // npc/re/instances/AirshipAssault.txt
	historia: [
		'O aparelho de Dali guarda a lembrança de um dirigível em pleno voo. A bordo estão Chaos, Iris, Loki e Fenrir, viajando como passageiros do Captain Ferlock, uma rena que não gosta de humanos.',
		'A feiticeira Arcana ataca com Wyverns e solta Gremlins por todo o navio. Eles vão direto para a Rune Engine, a pedra que mantém tudo no ar. Se ela quebrar, o dirigível cai.',
		'Você entra no meio da invasão e segura os andares de baixo enquanto os outros defendem o convés. O último problema a bordo vai ser o próprio capitão.'
	],
	antes: [
		['warn', 'Aqui se entra sozinho', 'O aparelho recusa quem não é líder. Cada personagem precisa do próprio grupo, nem que seja de uma pessoa.'],
		['info', 'Normal e difícil têm esperas separadas', 'Dá para fazer as duas no mesmo dia. Encerre a primeira antes de criar a segunda.']
	],
	mapas: [['1@air1', 'O convés', 300, 191, 19, 68], ['1@air1', 'O 1º andar', 300, 15, 6, 110], ['1@air1', 'O 2º andar', 300, 15, 131, 110], ['1@air2', 'O andar em chamas', 300, 15, 6, 110], ['1@air2', 'O convés, na volta', 300, 191, 19, 68]],
	premios: [['Dos monstros do caminho, raro', [[22046, 'Rotar Zairo e Beholder'], [20743, 'Gremlins e Acidus do 2º andar'], [15116, 'Acidus do andar em chamas e Wywern'], [23188, 'Rotar Zairo']]]]
};
const dirigivel = (opcao, hp) => [
	{ t: 'Ligue o aparelho e entre', m: 0, p: [[244, 73, 'Você chega', 'go', 'l'], [217, 67, 'Captain Ferlock', 'npc', 'd'], [253, 54, 'Descida', 'go', 'd']],
		d: `No Dimensional Device, escolha "Power Up the Device" e "${opcao}". Clique de novo e escolha "Use the Device". Lá dentro, fale com o Captain Ferlock e passe a conversa inteira: só então a descida abre, no leste do convés.`,
		dica: 'Se sair ou voltar à cidade, você pode entrar de novo só até 5 minutos depois da primeira entrada. Passou disso, a tentativa do dia acabou.' },
	{ t: '1º andar: 30 inimigos', m: 1, p: [[91, 68, 'Você chega', 'go', 'd'], [63, 91, 'Canto', 'mob'], [67, 30, 'Canto', 'mob'], [18, 61, 'Canto', 'mob', 'l'], [104, 72, 'Descida', 'go', 'u'], [104, 52, 'Descida', 'go', 'd']],
		d: 'Mate os 15 Rotar Zairos e os 15 Beholders. Precisa ser todos. Quando o último cai, abrem as duas descidas perto de onde você chegou; tanto faz qual usar.',
		dica: 'Os Rotar Zairos vêm até você, mas os Beholders não atacam primeiro. Se a descida não abrir, sobrou um parado num canto.' },
	{ t: '2º andar: a casa de máquinas', m: 2, p: [[101, 200, 'Você chega', 'go', 'u'], [101, 176, 'ou aqui', 'go', 'd'], [66, 159, 'Canto', 'mob', 'd'], [69, 213, 'Canto', 'mob'], [20, 187, 'Canto', 'mob', 'l'], [88, 189, 'Iris', 'npc', 'r']],
		d: 'Mais 30: 15 Gremlins e 15 Acidus, todos. Depois fale com Iris, na porta da casa de máquinas, até o motor explodir. As passagens são as mesmas por onde você chegou.',
		dica: 'Aqui quem fica parado são os Acidus. Sem a conversa com Iris, as passagens continuam fechadas.' },
	{ t: 'O andar em chamas', m: 3, p: [[104, 52, 'Você chega', 'go', 'd'], [69, 90, 'Canto', 'mob'], [63, 30, 'Canto', 'mob'], [18, 61, 'Canto', 'mob', 'l'], [88, 67, 'Subida', 'go', 'u']],
		d: 'O 1º andar de novo, agora pegando fogo, com 15 Beholders e 15 Acidus. Mate todos e use a subida para o convés, perto de onde você chegou.',
		dica: 'As explosões são só efeito e não ferem. De novo, procure os Beholders: eles esperam você bater.' },
	{ t: 'O Wywern no convés', m: 4, boss: true, p: [[247, 53, 'Você chega', 'go', 'u'], [229, 54, 'Fenrir', 'npc', 'r'], [235, 49, 'Wywern', 'boss', 'd']],
		d: 'Fale com Fenrir e passe a conversa inteira. O Wywern nasce ao lado, com 300 mil de HP.',
		dica: 'Ele não ataca primeiro: é ir até ele e bater. Quando cai, Iris aparece ali perto.' },
	{ t: 'Chefe: Captain Ferlock', m: 4, boss: true, p: [[232, 51, 'Iris', 'npc', 'r'], [247, 51, 'Ferlock', 'boss', 'l']],
		d: `Fale com Iris. O capitão enlouqueceu com o rifle novo e vai derrubar o dirigível sozinho. Ele nasce no leste do convés com ${hp} de HP.`,
		dica: 'Ele só começa a atirar depois do seu primeiro golpe. Use as suas bênçãos antes.' },
	{ t: 'Fale com Chaos para sair', m: 4, p: [[239, 58, 'Chaos', 'npc', 'r'], [244, 73, 'Portal para Dali', 'go', 'r']],
		d: 'Seis segundos depois da luta, Chaos aparece. Passe a conversa até o fim: ela dá 100 mil de EXP de base e 65 mil de classe e abre o portal, no norte do convés.',
		dica: 'O portal só abre no fim da conversa. Pegue os itens do capitão antes de sair.' }
];
const PITAYAS = [['1@lost', 'A entrada', 360, 141, 24, 42, 0, 20], ['1@lost', 'A fazenda', 360, -20, 0, 360, 0, 20], ['1@lost', 'O lado oeste', 360, 24, 212, 146, 0, 20], ['1@lost', 'O lado leste', 360, 150, 206, 150, 0, 20], ['1@lost', 'O jardim do Boss Meow', 360, 120, 268, 86, 0, 20]];

// Cor: o que vale para as duas dungeons do episódio 17.1
const COR_TROCA = ['O que fazer com as peças', 'Em Cor, a Rebellion (sp_cor 108,130) troca 30 Components e 5 Cores por um módulo de armadura. Ao lado, Elyumina faz uma arma OS sorteada por 50 Components e 1 Damaged Weapon, ou uma peça Illusion por 50 Cores.', [25669, 25723, 25668, 13493, 15376]];

// Sanctuary Purification (70): a missão de dentro do templo não termina no servidor de hoje. Depois da luta do cofre, Wolves.txt nunca liga o portal "#2mstep09" (2@nyr 120,141):
// a linha 2913 está comentada em OnFinal, então ninguém sai do cofre, o Security Device#2dms40 não aparece e a quest 17523 não vira 17526.
// Quando essa linha for ligada, troque para true: entram as etapas do templo, os dois prêmios e os inimigos de dentro.
const SANTUARIO_COFRE_ABRE = false;
const santuario = (sim, nao) => SANTUARIO_COFRE_ABRE ? sim : nao;

export default {
	1: {   // npc/instances/EndlessTower.txt
		frase: 'Suba 99 andares de monstros e acorde quem governa o topo.',
		historia: [
			'O capitão Janssen perdeu a frota numa tempestade e foi parar numa ilha com uma torre que some nas nuvens. Parte da tripulação entrou atrás de comida e nunca voltou.',
			'Cada andar guarda monstros de um canto de Rune-Midgarts, e de 5 em 5 há um MVP. Lá de cima, uma voz se diverte assistindo.',
			'No andar 100 está Entweihen Crothen, o braço direito dela. No 101, o dono da voz: Naght Sieger, o rei das trevas.'
		],
		antes: [['info', 'Quem sair pode voltar nas primeiras 4 horas', 'É só falar com a pedra de novo. Com a torre vazia por 5 minutos, ela fecha.']],
		mapas: [['1@tower', 'Andar 1', 400, 0, 344, 56], ['1@tower', 'Andares 1 a 25', 400], ['2@tower', 'Andares 26 a 50', 400], ['3@tower', 'Andares 51 a 75', 400], ['4@tower', 'Andares 76 a 99', 400], ['5@tower', 'Andar 100', 160, 62, 64, 54], ['6@tower', 'Andar 101: a fonte', 200, 0, 4, 100], ['6@tower', 'Andar 101: o trono', 200, 105, 60, 95]],
		etapas: [
			{ t: 'Gere a torre na pedra', m: 0, p: [[50, 355, 'Você chega aqui', 'go', 'r']],
				d: 'O líder fala com a Tower Protection Stone e escolhe "Generate dungeon Endless Tower". Depois, cada um fala com ela e escolhe "Enter the dungeon".',
				dica: 'O botão Ir desta janela leva direto à pedra. Assim ninguém paga os 10.000 zeny do barco do capitão Janssen.' },
			{ t: 'Pule andares com as cinzas', m: 0, p: [[50, 360, 'Brazeiro', 'npc', 'r']],
				d: 'O Immortal Brazier fica do lado da chegada. Com 1 Ashes of Darkness, ele leva ao andar 26; com 2, ao 51; com 3, ao 76.',
				dica: 'Cada um gasta as próprias cinzas, e só quem clica vai. Combinem o andar antes.' },
			{ t: 'Como passar de andar', m: 0, p: [[12, 369, 'Monstros', 'mob'], [12, 393, 'Portal', 'go']],
				d: 'Todo andar é igual: você chega embaixo à direita, os monstros nascem na faixa da esquerda e o portal fica no alto dela. Mate todos e espere 5 segundos.',
				dica: 'São 4 horas para tudo, uns 2 minutos e meio por andar. Monstro domado não conta como morto: use só dano.' },
			{ t: 'Andares 1 a 25', m: 1, p: [[362, 369, '5', 'boss'], [362, 285, '10', 'boss'], [362, 198, '15', 'boss'], [362, 114, '20', 'boss'], [362, 27, '25', 'boss']],
				d: 'MVPs: Golden Thief Bug (5), Mistress (10), Maya e Phreeoni (15), Drake (20) e Moonlight Flower (25).',
				dica: 'Passe pelo portal do 25 nos 2 primeiros minutos: cada um que passa ganha 1 Ashes of Darkness. Depois disso, o portal não dá mais nada.' },
			{ t: 'Andares 26 a 50', m: 2, p: [[362, 369, '30', 'boss'], [362, 285, '35', 'boss'], [362, 198, '40', 'boss'], [362, 114, '45', 'boss'], [362, 27, '50', 'boss']],
				d: 'MVPs: White Lady (30), Turtle General (35), Samurai Specter (40), Osiris (45), Pharaoh e Amon Ra (50).',
				dica: 'O portal do 50 dá outra cinza a quem passar nos 2 primeiros minutos.' },
			{ t: 'Andares 51 a 75', m: 3, p: [[362, 369, '55', 'boss'], [362, 285, '60', 'boss'], [362, 198, '65', 'boss'], [362, 114, '70', 'boss'], [362, 27, '75', 'boss']],
				d: 'MVPs: Evil Snake Lord (55), Egnigem Cenia e Doppelganger (60), Atroce (65), Orc Hero e Orc Lord (70), Baphomet e Dark Lord (75).',
				dica: 'No 57 vêm juntos Angeling, Arc Angeling, Deviling, Ghostring e Mastering: leve ataque com elemento, porque o Ghostring quase não sente golpe neutro. O portal do 75 também dá cinza.' },
			{ t: 'Andares 76 a 99', m: 4, p: [[362, 369, '80', 'boss'], [362, 285, '85', 'boss'], [362, 198, '90', 'boss'], [362, 114, '95', 'boss'], [272, 27, '99', 'mob']],
				d: 'MVPs: Fallen Bishop (80), Ifrit (85), Valkyrie Randgris (90) e Beelzebub (95). O 99 sorteia 7 levas entre 30.',
				dica: 'O portal do 99 dá a última cinza. Guarde 3 para a semana que vem: você já começa no 76.' },
			{ t: 'Andar 100: Entweihen Crothen', m: 5, boss: true, p: [[101, 72, 'Você chega', 'go'], [83, 85, 'Crothen', 'boss', 'd'], [106, 109, 'Cristal', 'npc']],
				d: 'Ela fica parada, cercada por 27 espinhos com até 5,4 milhões de HP cada. Quando ela cai, todos somem e o cristal aparece.',
				dica: 'Na primeira vez, o cristal manda você para Alberta. Volte à pedra dentro das 4 horas, use 3 cinzas para ir ao 76 e suba pelos portais, que continuam abertos.' },
			{ t: 'Andar 101: as levas', m: 6, p: [[32, 12, 'Você chega', 'go'], [45, 89, 'Fonte', 'loot'], [32, 100, 'Portal', 'go', 'r']],
				d: 'O portal do norte leva ao salão do trono. Lá, vêm 10 morcegos e, com pausas de 10 a 20 segundos para a voz falar, levas de 100, 60 e 40 guardiões.',
				dica: 'A Life Spring, antes do portal, enche HP e SP de graça e quantas vezes quiser.' },
			{ t: 'Chefe final: Naght Sieger', m: 7, boss: true, p: [[155, 64, 'Você chega', 'go', 'l'], [156, 143, 'Naght Sieger', 'boss', 'l'], [169, 127, 'Lost Soul', 'npc', 'l']],
				d: 'Ele nasce diante do trono 10 segundos depois da última leva. Quando cai, o Lost Soul aparece à direita e leva você para Alberta.',
				dica: 'Não saia sem ver o que ele deixou: com as duas Twin Edge na bolsa, o Lost Soul faz a Violet Fear na hora.' }
		],
		chefes: new Map([
			[1957, { papel: 'Andar 100', fases: [70, 60, 40, 30], resumo: 'Não sai do lugar, mas alcança 12 células. Os espinhos em volta curam, congelam e tiram bônus.', golpes: [
				['Thorn of Recovery', 'Quatro dos espinhos curam ela e os outros sem parar.', 'Vá direto nela: os espinhos somem quando ela cai. Se a cura vencer o seu dano, derrube esses primeiro (350 mil de HP, do tipo Ghost).', 1],
				['Cura total', 'Enche o HP se ficar sem alvo abaixo de 60%, ou se apanhar de quem ela não alcança.', 'Depois de começar, não recue nem deixe ela sem ninguém por perto.', 2],
				['Thorn of Purification', 'Tira os seus bônus e deixa a conjuração mais lenta.', 'Tenha as bênçãos à mão para refazer.', 1],
				['Meteor Storm', 'Chuva de meteoros, também quando é alvo de magia.', 'Saia da área e resista a Fire.', 1],
				['Abaixo de 40%', 'Pulse Strike empurra e fere todos em volta; abaixo de 30%, Soul Destroyer.', 'Guarde o dano forte para acabar rápido daqui em diante.', 2]] }],
			[1956, { papel: 'Chefe final, andar 101', fases: [80, 50], resumo: 'É do tipo Ghost 4: golpe neutro quase não tira nada. Use elemento.', golpes: [
				['Storm Gust e Meteor Storm', 'Magias de nível máximo em área, conjuradas em 1 segundo ou menos.', 'Imunidade a congelar para quem fica na frente e quem cura.', 2],
				['Hell\'s Judgement', 'Golpe que pega o salão quase todo em volta dele e pode amaldiçoar.', 'Conjura por 1 segundo: se estiver com pouco HP, cure antes.', 2],
				['Wide Freeze', 'Abaixo de 80%, congela todos em 14 células.', 'Imunidade a congelar.', 1],
				['Wide Silence', 'Cala todos em 14 células.', 'Green Potion ou imunidade a silêncio.', 1],
				['Dark Illusions', 'Chama 4 ajudantes e repõe quando sobram 3 ou menos.', 'Não persiga: continue nele.', 1],
				['Cura total', 'Enche o HP se apanhar de alguém que ele não consegue alcançar.', 'Fique sempre onde ele chega. Nada de atirar de cima de obstáculo.', 2]] }]
		]),
		premios: [
			['Pelos andares', [[6000, '1 em cada portal: andares 25, 50, 75 e 99, nos 2 primeiros minutos']]],
			['Do Naght Sieger', [[13412, 'metade da Violet Fear'], [13413, 'a outra metade'], [1185, 'o Lost Soul junta as duas']]]
		],
		troca: ['A Violet Fear', 'O Lost Soul junta as duas Twin Edge numa espada de duas mãos. Refino, cartas e efeitos delas se perdem. Só dá para fazer lá em cima.', [13412, 13413, 1185]]
	},
	2: {   // npc/instances/SealedShrine.txt
		frase: 'Desça à cripta do mosteiro e prenda Baphomet de novo no altar.',
		historia: [
			'Embaixo do mosteiro de St. Capitolina, uma lápide com chifres marca o lugar onde guerreiros antigos prenderam Baphomet. Quase todos morreram para fechar aquele selo.',
			'Com a volta de Satan Morocc, a prisão começou a ceder. Friar Patrick procura quem desça para refazer o que foi feito séculos atrás.',
			'Um dos antigos ainda está lá. A alma dele ficou presa num pingente, ao lado do próprio corpo, esperando alguém que a deixe terminar o serviço.'
		],
		antes: [['warn', 'É uma entrada só', 'Quem morrer e voltar para a cidade, ou sair antes, não entra de novo até a espera acabar.'], ['info', 'Skills bloqueadas lá dentro', 'Safety Wall, Assumptio e Teleport não funcionam.']],
		mapas: [['1@cata', 'A entrada', 300, 70, 146, 90, 30, 0], ['1@cata', 'As lápides do norte', 300, 72, 44, 194, 30, 0], ['1@cata', 'As lápides do sul', 300, 76, 4, 200, 30, 0], ['1@cata', 'O 1º andar', 300, 0, -30, 300, 30, 0], ['2@cata', 'O altar de Baphomet', 160, 9, 7, 142]],
		etapas: [
			{ t: 'Abra o selo no mosteiro', m: 0, p: [[100, 224, 'Você chega', 'go', 'u']],
				d: 'O líder fala com Friar Patrick e escolhe "I want to enter.". Depois, cada um toca a Grave of Baphomet, logo ao lado dele (306,151), e escolhe "Touch the stone.".',
				dica: 'Um membro conectado abaixo do nível 75 já impede a abertura. Se a espera acabou, a primeira conversa só limpa a maldição: fale outra vez para abrir.' },
			{ t: 'Ouça a lápide que fala', m: 0, p: [[100, 224, 'Você chega', 'go', 'l'], [141, 221, 'Lápide falante', 'npc', 'u']],
				d: 'Clique na lápide a leste da chegada e escolha "Waited for me?". Qualquer pessoa do grupo pode fazer isso. Ela pede o pingente que ficou com o corpo do herói.',
				dica: 'Sem essa conversa, a lápide do pingente responde como as outras. A opção "Who are you?" é só história.' },
			{ t: 'Ache o pingente: norte', m: 1, p: [[86, 214, '1', 'loot'], [118, 182, '2', 'loot'], [88, 154, '3', 'loot'], [193, 182, '4', 'loot'], [200, 209, '5', 'loot'], [230, 195, '6', 'loot'], [253, 156, '7', 'loot']],
				d: 'O pingente está em uma de 13 lápides, sorteada a cada visita. Clique em cada uma até receber o Pendant of Spirit. Estas são as 7 da metade norte.',
				dica: 'Dividam o andar: qualquer um pode achar. Quem não for o líder passa o pingente para ele pela troca.' },
			{ t: 'Ache o pingente: sul', m: 2, p: [[127, 116, '8', 'loot'], [90, 98, '9', 'loot'], [188, 84, '10', 'loot'], [127, 32, '11', 'loot'], [244, 42, '12', 'loot'], [267, 30, '13', 'loot']],
				d: 'Não estava no norte? Restam estas 6. Com o pingente na mochila, o líder volta à lápide falante (141,221) e entrega.',
				dica: 'A 8 e a 9 são as mais perto da entrada; a 10, a 12 e a 13, as mais longe.' },
			{ t: 'A alma do herói e os apóstolos', m: 3, p: [[141, 221, 'Lápide falante', 'npc', 'u'], [176, 119, 'Alma do herói', 'npc', 'd']],
				d: 'A alma aparece no centro. Na mesma conversa, o líder ouve "What is Essence of Fire?", "What is a Token of Apostle?" e "What should I do?", e só então escolhe "I am ready.". Isso solta 15 inimigos chamados "Apostle of Baphomet" pelo andar.',
				dica: 'Quem dá o golpe final em um deles recebe 1 Token of Apostle. Cada pessoa precisa de 1 para descer, e dá para passar pela troca. Procure pelo nome: os outros monstros não dão nada.' },
			{ t: 'O fogo das tochas', m: 3, p: [[157, 139, '1', 'loot', 'r'], [193, 138, '2', 'loot', 'l'], [193, 102, '3', 'loot', 'l'], [157, 102, '4', 'loot', 'r'], [113, 112, '5', 'loot'], [155, 14, '6', 'loot'], [246, 56, '7 e 8', 'loot'], [267, 154, '9', 'loot'], [267, 210, '10', 'loot']],
				d: 'Só o líder pega o fogo, e cada tocha dá 1 Essence of Fire uma única vez. Ele precisa de 10, mais 1 Token of Apostle, para falar com a alma. Há mais duas tochas a oeste, em 85,182 e 71,42.',
				dica: 'Atalho: se outra pessoa do grupo, com um Token na mochila, falar com a alma antes, ela aceita e dispensa as 10 essências. Quem não é líder perde metade do HP se tocar numa tocha.' },
			{ t: 'Abra o portão', m: 3, p: [[176, 119, 'Alma do herói', 'npc', 'u'], [281, 12, 'Portão', 'go', 'r']],
				d: 'O líder fala com a alma mais uma vez e o portão abre no canto sudeste. Cada um passa com o próprio Token, que some na passagem.',
				dica: 'Do "I am ready." até o portão abrir são 58 minutos. Estourou, todos vão para fora e a espera continua contando.' },
			{ t: 'Acorde Baphomet', m: 4, p: [[80, 144, 'Você chega', 'go', 'l'], [50, 67, 'Emboscada', 'mob', 'u'], [109, 67, 'Emboscada', 'mob', 'u'], [79, 39, 'Emboscada', 'mob', 'd'], [79, 65, 'Main Altar', 'npc', 'd']],
				d: 'Vá até o salão do meio. O líder clica no Main Altar e, 17 segundos depois, Baphomet nasce ali mesmo.',
				dica: 'Cada entrada do salão (oeste, leste e sul) solta 16 inimigos quando alguém passa pela primeira vez. Durante a luta, elas armam de novo a cada 5 minutos.' },
			{ t: 'Chefe: Baphomet e os cinco altares', m: 4, boss: true, p: [[79, 64, 'Baphomet', 'boss', 'd'], [79, 81, 'Centro', 'npc', 'u'], [123, 109, '2 horas', 'npc', 'u'], [123, 22, '4 horas', 'npc', 'd'], [35, 21, '8 horas', 'npc', 'd'], [35, 109, '10 horas', 'npc', 'u']],
				d: 'Ele nasce invencível. O altar do centro acende 26 segundos depois; daí em diante, a cada 70 segundos, um dos cinco é sorteado e a tela diz qual, como num relógio. Puxe Baphomet até perto do altar aceso e clique nele: a proteção cai.',
				dica: 'Quem ativa perde metade do HP, vira pedra por até 20 segundos e só pode ativar outro depois de 3 minutos. Tentar antes custa mais metade e não funciona. Revezem. Os altares param depois de 1 hora.' },
			{ t: 'Saia pela alma do herói', m: 4, p: [[80, 63, 'Alma do herói', 'npc', 'u']],
				d: 'A alma aparece no meio do salão. Pegue o que caiu no chão, fale com ela e escolha "Let me leave the shrine.". Ela leva só quem falou.',
				dica: 'Caiu uma Cursed Baphomet Doll? É raro, e ela vira um chapéu no mosteiro. Veja embaixo para que serve.' }
		],
		chefes: new Map([
			[1929, { papel: 'O prisioneiro da cripta', fases: [70, 60, 50, 30], resumo: 'O HP é baixo para você. O que segura a luta é a invencibilidade: sem os altares, cada acerto tira só 1.', golpes: [
				['Invencível', 'Usa assim que nasce e repete a cada minuto. Enquanto dura, cada acerto tira 1 de HP, e ele anda mais rápido e bate com o dobro da força.', 'Guarde os golpes fortes para depois do altar. A janela dura no máximo 1 minuto.', 2],
				['Altar aceso', 'Ativado com ele a até 10 células, tira a invencibilidade na hora.', 'Puxe primeiro, ative depois. Com ele longe, o altar se apaga à toa.', 0],
				['Hell\'s Judgement', 'Abaixo de 50%, fere todos em 14 células a cada 15 segundos, quase sem conjuração.', 'Fique com o HP cheio quando ele chegar à metade.', 2],
				['Full Heal', 'Recupera todo o HP se apanhar de quem ele não alcança, ou se ficar parado sem alvo abaixo de 60%.', 'Mantenha alguém sempre por perto e lute onde ele consiga chegar em você.', 1],
				['Pulse Strike', 'Depois de 2,5 segundos de conjuração, fere e empurra 7 células quem está em volta.', 'Volte logo. Se você ia ativar o altar, espere o empurrão passar.', 1],
				['Lord of Vermilion e Dark Breath', 'Raios em área e sopro Dark, de longe ou de perto. Ainda chama 6 Baphomet Jr.', 'Resistência a Dark e Wind ajuda. Os Baphomet Jr. caem com qualquer área.', 1]] }]
		]),
		premios: [],
		troca: ['Para que serve a Cursed Baphomet Doll', 'Rust Blackhand (prt_monk 261,91) faz a Gigantic Majestic Goat com 1 boneca, 1 Majestic Goat, 30 Crystal of Darkness, 50 Fragment of Darkness e 990.000 zeny. Tenha um pouco mais que isso: o valor exato ele recusa.', [5374, 6004, 2256, 7799, 7798]]
	},
	3: {   // npc/instances/OrcsMemory.txt
		frase: 'Entre escondido na lembrança dos orcs e pare a xamã que os controla.',
		historia: [
			'Num campo de orcs perto de Geffen, o Mad Scientist montou uma estátua com pedaços da fenda dimensional. Quem senta nas mãos dela vai parar no passado da tribo.',
			'Lá, a xamã Cargalache tomou a vontade dos orcs e usa os próprios companheiros em rituais. Só Kruger, um orc que escapou, tenta detê-la.',
			'Ele recebe você como o reforço que esperava. O plano é entrar sem barulho, romper os lacres dos dois andares e dar a Kruger a chance de matar a xamã.'
		],
		antes: [['warn', 'O limite de nível vale para o grupo todo', 'Um só membro conectado fora de 30 a 80 já faz a pedra recusar todos. Desconecte ou tire do grupo quem passou.'], ['info', 'Dá para voltar', 'Quem morrer ou sair entra de novo pela mesma pedra enquanto a dungeon existir. Depois da espera, a primeira conversa só limpa o registro.']],
		mapas: [['1@orcs', '1ª zona', 200, 84, 10, 116], ['1@orcs', '2ª zona', 200, 82, 86, 94], ['1@orcs', '3ª zona', 200, 24, 22, 96], ['1@orcs', '4ª zona', 200, 2, 106, 88], ['2@orcs', '2º andar, noroeste', 200, 24, 84, 108], ['2@orcs', '2º andar, sudoeste', 200, 24, 22, 80], ['2@orcs', '2º andar, leste', 200, 84, 48, 110], ['2@orcs', 'O altar da xamã', 200, 100, 3, 100]],
		etapas: [
			{ t: 'Entre pela pedra e acorde Kruger', m: 0, p: [[179, 15, 'Você chega', 'go', 'r'], [180, 29, 'Kruger', 'npc', 'r'], [140, 86, 'Enchanted Orc', 'mob', 'u'], [168, 125, 'Portal', 'go', 'r']],
				d: 'O líder escolhe "Reserve the Orc\'s Memory" e cada um entra pela mesma pedra. Lá dentro, clique em Kruger. O primeiro Enchanted Orc aparece 1 minuto depois; mate ele e o portal do norte abre.',
				dica: 'Vá andando durante o discurso: os orcs só surgem aos 56 segundos.' },
			{ t: '1º andar: 2ª zona', m: 1, p: [[168, 130, 'Você chega', 'go', 'r'], [106, 108, 'Enchanted Orc', 'mob', 'd'], [89, 94, 'Portal', 'go', 'l']],
				d: 'Siga para oeste e mate o Enchanted Orc no fundo da zona. O portal fica logo abaixo dele.',
				dica: 'Procure pelo nome "Enchanted Orc". Cada orc comum que você mata volta amontoado na saída da 4ª zona, muitas vezes mais forte, então passe sem lutar.' },
			{ t: '1º andar: 3ª zona', m: 2, p: [[85, 85, 'Você chega', 'go', 'u'], [35, 43, 'Enchanted Orc', 'mob', 'd'], [38, 105, 'Portal', 'go', 'l']],
				d: 'O Enchanted Orc está no canto sudoeste. Depois, suba até o portal no canto noroeste.',
				dica: 'Raramente, matar um orc comum chama 20 Stalactic Golems para a saída da 4ª zona. É mais um motivo para passar direto.' },
			{ t: '1º andar: 4ª zona', m: 3, p: [[38, 110, 'Você chega', 'go', 'l'], [22, 180, 'Enchanted Orc', 'mob', 'l'], [21, 189, 'Descida', 'go', 'l']],
				d: 'O último Enchanted Orc está no canto noroeste, cercado por tudo que se juntou ali. Quando ele cai, os outros monstros do andar somem e a descida abre.',
				dica: 'Não limpe a sala: cada morte traz outro no lugar. Golpe em área em cima do Enchanted Orc resolve.' },
			{ t: '2º andar: a trilha dos braseiros', m: 4, p: [[32, 171, 'Você chega', 'go', 'u'], [35, 169, 'Kruger', 'npc', 'l'], [26, 164, '1', 'npc', 'd'], [55, 155, '2', 'npc', 'd'], [108, 146, '3', 'npc', 'd'], [98, 171, '4', 'npc', 'u'], [109, 156, 'Safeguard Chief', 'mob', 'r'], [48, 100, 'Portal', 'go', 'l']],
				d: 'Clique em Kruger e espere 24 segundos. O líder acende os 4 braseiros na ordem, 5 segundos parado em cada um. O último chama o Safeguard Chief; mate ele e o portal do sul abre.',
				dica: 'Só o líder consegue acender, e o próximo braseiro só responde depois do anterior. Proteja quem está acendendo.' },
			{ t: '2º andar: a segunda trilha', m: 5, p: [[47, 93, 'Você chega', 'go', 'l'], [35, 92, '1', 'npc', 'r'], [32, 70, '2', 'npc', 'r'], [70, 31, '3', 'npc', 'd'], [84, 51, '4', 'npc', 'd'], [67, 64, 'Orc Sniper', 'mob', 'u'], [101, 55, 'Portal', 'go', 'u']],
				d: 'De novo 4 braseiros em ordem. No fim aparece o Orc Sniper, no meio da zona. Mate ele e saia pelo leste.',
				dica: 'Dez segundos depois da morte, outro igual surge perto de onde você chegou. Ignore: o portal já está aberto.' },
			{ t: '2º andar: a terceira trilha', m: 6, p: [[107, 55, 'Você chega', 'go', 'd'], [142, 145, '1', 'npc', 'u'], [162, 134, '2', 'npc', 'l'], [144, 117, '3', 'npc', 'l'], [136, 98, '4', 'npc', 'r'], [152, 147, 'Depraved Orc Spirit', 'mob', 'l'], [167, 104, 'Portal', 'go', 'u']],
				d: 'O primeiro braseiro é o mais longe: suba tudo e venha descendo. O quarto chama o Depraved Orc Spirit lá em cima, perto do primeiro. Mate ele e siga para o portal do leste.',
				dica: 'Quando o espírito cai, a xamã e o Orc Hero já nascem no altar. Façam as bênçãos antes de passar pelo portal.' },
			{ t: 'Chefe: Shaman Cargalache', m: 7, boss: true, p: [[167, 95, 'Você chega', 'go', 'u'], [185, 8, 'Cargalache', 'boss', 'r'], [179, 15, 'Orc Hero', 'boss', 'r']],
				d: 'Desça até o altar. Só a Shaman Cargalache precisa cair para terminar. O Depraved Orc Hero fica ao lado dela e é quem bate de verdade.',
				dica: 'Ela tem 50 mil de HP e skills fracas. Se o grupo não aguenta o Orc Hero, foque nela e saia. Dos dois, só ele deixa itens.' },
			{ t: 'Kruger e a saída', m: 7, p: [[172, 13, 'Kruger', 'npc', 'u'], [182, 8, 'Saída', 'go', 'r']],
				d: 'Kruger aparece caído ao lado do altar. Fale com ele para ouvir o fim da história e saia pelo portal onde a xamã estava.',
				dica: 'A conversa é só história. Ele não entrega item nem EXP.' }
		],
		chefes: new Map([
			[1087, { papel: 'O guarda-costas da xamã', fases: [50, 30], resumo: 'Aparece como Depraved Orc Hero. Recebe só 10% do dano e luta junto da Cargalache. A morte dele não é necessária para terminar.', golpes: [
				['Spiral Pierce', 'Cinco acertos seguidos em um alvo, depois de 1 segundo de conjuração.', 'Quem segura o chefe fica com o HP cheio.', 2],
				['Oito High Orcs', 'Chama 8 High Orcs e repõe quando sobram 3 ou menos.', 'Derrube ele em vez dos High Orcs.', 1],
				['Fúria', 'Abaixo de 30%, ganha ataque e velocidade de ataque por um tempo.', 'Guarde seus golpes fortes para passar rápido por esse trecho.', 2],
				['Cura', 'Abaixo de 50%, se ficar sem alvo, cura a si mesmo a cada 10 segundos.', 'Não solte a luta no meio.', 1],
				['Break armor e Thunder Storm', 'Pode quebrar a sua armadura e solta raios em área.', 'Armadura que não quebra, ou uma reserva na mochila.', 1]] }]
		]),
		premios: []
	},
	4: {   // npc/instances/NydhoggsNest.txt
		frase: 'O guardião de Yggdrasil foi embora. Quem ficou no ninho foi a sombra.',
		historia: [
			'Nidhoggur guardava uma raiz da árvore do mundo, e só os Laphine marcados por ele podiam entrar no ninho. Um dia ele partiu, sem dizer por quê, e deixou a própria sombra.',
			'A sombra enlouqueceu e bebe a raiz até secar. Laphine e Sapha brigam há cem anos culpando um ao outro pela doença da árvore, sem saber disso.',
			'O espírito de Yggdrasil ainda está lá dentro, quase sem forças. Ele consegue abrir o caminho até a sombra, mas só por meia hora.'
		],
		antes: [['warn', 'Depois da cachoeira não há volta', 'Quem passou ao 2º andar e saiu ou morreu não entra mais. Quem só esteve no 1º andar ainda pode voltar.'], ['info', 'A caminhada é longa', 'São uns 500 passos no 1º andar e 700 no 2º, sem teleporte. Leve algo que aumente a velocidade.']],
		mapas: [['1@nyd', 'As raízes', 400], ['1@nyd', 'Os doze guardiões', 400, 172, 190, 130], ['2@nyd', 'A descida', 400], ['2@nyd', 'O ninho', 400, 100, 192, 200]],
		etapas: [
			{ t: 'Peça entrada no portão de pedra', m: 0, p: [[32, 36, 'Você chega', 'go', 'l']],
				d: 'Na primeira vez, cada um escolhe "\'Guardian\'s spell\'!" para ser aceito. Depois o líder escolhe "Please allow me to enter." e todos entram com "I want to go in.".',
				dica: 'Um membro conectado abaixo do nível 70 impede a entrada. Se a espera acabou, a primeira conversa só limpa o registro: fale outra vez.' },
			{ t: 'Ache o espírito de Yggdrasil', m: 0, p: [[32, 36, 'Você chega', 'go', 'l'], [120, 110, 'Suba e volte ao sul', 'go', 'u'], [225, 34, 'Contorne pelo sul', 'go', 'd'], [196, 136, 'Atravesse o meio', 'go', 'l'], [213, 277, 'Yggdrasil', 'npc', 'u']],
				d: 'Atravesse o andar até o espírito, no norte. O líder escolhe "What do you mean?", segue a conversa e termina com "Leave it to us.". É isso que começa a prova.',
				dica: 'Os 160 monstros do caminho renascem na hora e não contam para nada. Passe direto e só converse quando todos chegarem.' },
			{ t: 'Mate os 12 guardiões', m: 1, p: [[220, 251, '2', 'mob'], [240, 271, '2', 'mob'], [200, 200, '1', 'mob'], [210, 210, '1', 'mob'], [225, 267, '2', 'mob'], [245, 235, '1', 'mob'], [255, 255, '1', 'mob'], [225, 245, '1', 'mob'], [230, 280, '1', 'mob']],
				d: 'Doze inimigos chamados "Nidhoggur\'s Guardian" surgem em volta do espírito. Os números do mapa dizem quantos nascem em cada ponto. Mate todos em 30 minutos.',
				dica: 'Rhynchos e Phyllas comuns têm a mesma cara: olhe o nome antes de bater. Se o tempo acabar, todos são mandados embora e a tentativa se perde.' },
			{ t: 'Atravesse a cachoeira', m: 1, p: [[213, 277, 'Yggdrasil', 'npc', 'd'], [195, 316, 'Cachoeira', 'go', 'd']],
				d: 'Com o último guardião, o andar fica vazio e a passagem abre no norte, atrás da árvore. Entre nela.',
				dica: 'Refaça as bênçãos e confira as poções aqui. É o último ponto de onde ainda dá para sair e voltar.' },
			{ t: 'Desça até o círculo', m: 2, p: [[200, 10, 'Você chega', 'go', 'l'], [30, 48, 'Oeste e norte', 'go', 'l'], [16, 173, 'Vire a leste', 'go', 'l'], [142, 110, 'Desça', 'go', 'r'], [199, 178, 'Círculo', 'go', 'l']],
				d: 'Vá para oeste pelo sul do mapa, suba pela borda, siga para leste e contorne até o círculo no meio do lado norte. Ele leva ao ninho.',
				dica: 'São outros 160 monstros que renascem na hora. Não há nada para matar aqui, então corra.' },
			{ t: 'Chefe: Nidhoggur\'s Shadow', m: 3, boss: true, p: [[199, 255, 'Você chega', 'go', 'd'], [199, 268, 'O líder chama', 'npc', 'l'], [199, 327, 'A sombra', 'boss', 'u']],
				d: 'A sombra nasce quando o líder dá uns passos para o norte. Bata nela sem parar: depois de 3 minutos de luta, ela manda todos para um dos quatro cantos do ninho.',
				dica: 'Se ela cair antes dos 3 minutos, ninguém passa pelos cantos. O líder só deve andar quando todos estiverem prontos.' },
			{ t: 'Se a luta passar de 3 minutos', m: 3, boss: true, p: [[115, 278, 'Sangue', 'mob', 'd'], [115, 373, 'Gelo', 'mob', 'u'], [284, 278, 'Sono', 'mob', 'd'], [284, 374, 'Veneno', 'mob', 'u'], [199, 327, 'A sombra', 'boss', 'd']],
				d: 'O canto é sorteado. A chegada tira de 50% a 80% do HP, ou metade do SP no do sono, e ainda prende, envenena ou faz sangrar. Mate os 5 guardiões do canto para a saída abrir e volte ao centro.',
				dica: 'Antes disso, tentar sair traz você de volta ao ponto de chegada. Em 3 minutos sem matar os 5, vem outro sorteio. Depois de matar, são mais 3 minutos livres com a sombra.' },
			{ t: 'Fale com Yggdrasil e saia', m: 3, p: [[202, 324, 'Yggdrasil', 'npc', 'u']],
				d: 'O espírito aparece no meio do ninho. Cada um precisa falar com ele e escolher "Please let me out.": é essa conversa que libera o prêmio lá fora.',
				dica: 'Não saia por Butterfly Wing nem espere o tempo acabar: sem falar com ele, não há prêmio.' },
			{ t: 'Conte a notícia e receba', m: 3, p: [[202, 324, 'Saída', 'go', 'u']],
				d: 'Escolha um lado. Laphine: fale com Commander Lebiordirr (spl_in01 109,60) e depois com Aide Arioss (104,56). Sapha: fale com Neat Etorr (man_in01 311,57).',
				dica: 'Vá com o Ring of the Ancient Wise King equipado, ou eles não entendem você. Os dois lados dão a mesma EXP, e só um paga por visita.' }
		],
		chefes: new Map([
			[2022, { papel: 'A sombra do guardião', fases: [75, 50, 40, 30, 15], resumo: 'Fica mais perigosa quanto mais a luta demora, por status, por área e pelos quatro cantos. Terminar em menos de 3 minutos evita quase tudo.', golpes: [
				['Os quatro cantos', 'Aos 3 minutos, joga o grupo inteiro num canto sorteado, com dano, status e 5 guardiões.', 'Mate os 5 e volte. O HP dela continua onde estava.', 2],
				['Magic Mirror', 'Por 30 segundos, a cada 2 minutos, pode devolver a magia que recebe.', 'Quem usa magia espera o espelho acabar, ou se protege antes.', 2],
				['Hell\'s Judgement e Earthquake', 'Abaixo de 50%, área de 14 células após 7 segundos. Abaixo de 30%, tremor de 7 células após 10 segundos.', 'A conjuração é longa: derrube a sombra antes ou se afaste.', 2],
				['Sono, maldição e pedra', 'Sono já nos primeiros 5% de dano, maldição abaixo de 75% e pedra abaixo de 40%, sempre em 14 células.', 'Imunidade a sono e a pedra é o que mais ajuda aqui.', 1],
				['Cinco Dark Shadows', 'Nasce com 5 ajudantes de 434 mil de HP e chama outros quando sobram 3 ou menos.', 'Fique na sombra. Área para tirar os ajudantes do caminho.', 1],
				['Dispel', 'A cada 30 segundos, pode tirar as bênçãos do alvo.', 'Quem segura a sombra refaz as bênçãos sempre que elas caírem.', 1]] }]
		]),
		premios: [
			['Com Aide Arioss (Laphine)', [[6081, '10 por visita, mais 1,5 milhão de EXP de base e 350 mil de classe']]],
			['Com Neat Etorr (Sapha)', [[6080, '10 por visita, com a mesma EXP']]]
		],
		troca: ['Para que serve a Splendide Coin', 'Em Eclage (ecl_in01), Naphara (66,95) vende uma luva de atributo por 10, e o vizinho Nattuer (64,97) tenta abrir um slot nela por 5. A chance é de 5% e a luva quebra se falhar.', [6081, 2917, 2918, 2919, 2920, 2921, 2922]]
	},
	5: {   // npc/re/instances/HazyForest.txt
		frase: 'Um labirinto de árvores e portais no caminho de Mora.',
		historia: [
			'A Hazy Forest fica entre a Bifrost e Mora. Os Laphines guardam a entrada e quase ninguém passa: a floresta gira em círculos e não gosta de estranhos.',
			'Quem cuida dela são os jardineiros. Cada um tem uma árvore que tranca a passagem, e a floresta sussurra de um para o outro conforme você avança.',
			'No meio do labirinto vaga um dragão roxo enlouquecido. Loki, da guilda dos Assassins, está na entrada à procura de uma guardiã de cabelo roxo.'
		],
		antes: [
			['warn', 'Não dá para usar Fly Wing aqui', 'A saída é só pelos portais, e um errado leva de volta ao começo. Siga os números do mapa.'],
			['info', 'O dragão é opcional', 'Ele aparece em 1 de 6 lugares e não tranca a saída. Só vale parar por ele na primeira vez ou pelos itens que ele deixa.']
		],
		mapas: [['1@mist', 'A entrada', 400, 74, 14, 64, 0, 0], ['1@mist', 'A sala de Tom e a de Tomba', 400, 106, 16, 152, 0, 0], ['1@mist', 'Do 6 à árvore de Remi', 400, 116, 54, 146, 0, 0], ['1@mist', 'Primeiro trecho inteiro', 400, 24, 18, 245, 0, 0], ['1@mist', 'A chegada e a sala de Ron', 400, 208, 122, 100, 0, 0], ['1@mist', 'Segundo trecho', 400, 52, 130, 264, 0, 0], ['1@mist', 'A sala de Mona', 400, 126, 226, 122, 0, 0], ['1@mist', 'Segundo trecho, lado oeste', 400, 66, 162, 200, 0, 0], ['1@mist', 'Terceiro trecho', 400, 80, 140, 260, 0, 0], ['1@mist', 'Terceiro trecho inteiro', 400, 44, 70, 308, 0, 0]],
		etapas: [
			{ t: 'Registre o grupo e entre no tronco', m: 0, p: [[89, 29, 'Você chega aqui', 'go', 'r'], [97, 30, 'Mysterious Young Man', 'npc', 'l'], [109, 70, '1', 'go', 'r'], [104, 23, 'Volta para fora', 'go', 'd']],
				d: 'O líder fala com o Laphine Soldier e escolhe "Venture into the Hazy Forest.". Cada um entra pelo Log Tunnel, logo ao norte dele (161,355). Lá dentro, suba até o portal 1.',
				dica: 'A regra do labirinto: em sala pequena, o próximo portal está colado na sua chegada, entre nele. Os números marcam as salas em que isso não vale ou em que é preciso andar até o outro lado.' },
			{ t: 'Tom e Tomba', m: 1, p: [[249, 120, 'Tom', 'mob', 'd'], [247, 123, '2 árvore', 'go', 'u'], [180, 63, '3', 'go', 'd'], [116, 84, '4', 'go', 'r'], [200, 64, 'Tomba', 'mob', 'd'], [225, 98, '5 árvore', 'go', 'l']],
				d: 'Depois do 1, siga três portais colados e você cai na sala de Tom. Derrube Tom, clique na árvore dele, "Chop down the garden tree.", e entre no portal que abre no lugar. Vá ao 3, ao 4 e ao portal colado: Tomba está onde você chega.',
				dica: 'A árvore só cai com o dono morto. Na sala de Tom, o portal ao lado da chegada (236,110) volta ao começo. A árvore de Tomba fica no alto da sala dele.' },
			{ t: 'Remi', m: 2, p: [[133, 195, '6', 'go', 'r'], [217, 110, '7', 'go', 'l'], [234, 67, '8', 'go', 'r'], [242, 77, '9', 'go', 'l'], [154, 184, 'Remi the Tired', 'mob', 'd'], [159, 184, '10 árvore', 'go', 'l'], [153, 137, 'Chega aqui', 'go', 'd']],
				d: 'Pegue o 6, o 7, o 8 e o 9, nessa ordem. Você chega ao pé de um corredor: suba até Remi the Tired e corte a árvore ao lado dele.',
				dica: 'Nas salas do 6, do 7 e do 8, o portal colado na chegada só volta para a sala anterior. Atravesse a sala.' },
			{ t: 'Rem e a saída do primeiro trecho', m: 3, p: [[48, 41, '11', 'go', 'r'], [101, 107, 'Rem', 'mob', 'l'], [61, 39, '12 árvore', 'go', 'l'], [61, 88, '13', 'go', 'u'], [254, 151, '14', 'go', 'u']],
				d: 'O 11 e dois portais colados levam a Rem the Gardener. Derrube, saia pelo portal colado e você volta à sala de antes: corte a árvore dela (12). Mais três colados, atravesse até o 13, mais dois colados e entre no 14.',
				dica: 'Na sala do 14, o portal ao lado da chegada (235,152) volta muito atrás. Vá para o lado direito da sala.' },
			{ t: 'Segundo trecho: Ron', m: 4, p: [[271, 164, 'Você chega', 'go', 'l'], [275, 211, '15', 'go', 'l'], [301, 141, '16', 'go', 'l'], [227, 178, 'Ron', 'mob', 'u'], [230, 179, '17 árvore', 'go', 'd'], [268, 183, 'Dragão?', 'boss', 'l']],
				d: 'Suba até o 15. Na sala seguinte, suba até o 16. Siga dois portais colados e você cai na sala de Ron the Gardener: derrube e corte a árvore dele.',
				dica: 'Na sala de Ron, o portal colado (212,177) volta para a chegada do segundo trecho.' },
			{ t: 'Rover', m: 5, p: [[304, 237, 'Rover', 'mob', 'u'], [285, 225, '18', 'go', 'd'], [72, 274, 'Sai aqui, dragão?', 'go', 'l'], [61, 282, '19', 'go', 'u'], [267, 213, '20', 'go', 'r']],
				d: 'Siga quatro portais colados até a sala de Rover the Strutter. A árvore dele (18) está colada na chegada, mas ele fica no canto de cima, à direita. Derrube, volte e corte. Depois, 19 e 20.',
				dica: 'O portal ao lado de Rover (301,237) dá uma volta curta por portais colados e termina junto da árvore. É mais rápido que voltar andando.' },
			{ t: 'Mona', m: 6, p: [[158, 317, 'Você chega', 'go', 'r'], [161, 316, '22 árvore', 'go', 'l'], [134, 287, '21', 'go', 'd'], [239, 253, 'Mona', 'mob', 'l']],
				d: 'Do 20, siga quatro portais colados até a árvore de Mona, ainda trancada. Desça a sala até o 21, siga o portal colado e derrube Mona the Seedseeker. Mais quatro colados e você está de volta à árvore: corte.',
				dica: 'Do 21 até a volta, cada sala tem um portal só. Não dá para errar: é sempre o colado.' },
			{ t: 'Namon e a saída do segundo trecho', m: 7, p: [[111, 203, '23', 'go', 'u'], [89, 173, 'Namon', 'mob', 'd'], [204, 299, '24 árvore', 'go', 'l'], [183, 304, 'Loki volta aqui', 'npc', 'u'], [197, 299, '25', 'go', 'd'], [195, 206, '26', 'go', 'r'], [84, 273, '27', 'go', 'r'], [182, 263, 'Dragão?', 'boss', 'r'], [194, 350, 'Dragão?', 'boss', 'l']],
				d: 'Você chega ao lado do 23. Desça antes até Brave Namon, derrube, volte ao 23 e siga um colado. Na sala comprida, suba até a árvore dele. Depois, 25, 26, dois colados e o 27. Sad Neoron e Spyder ficam fora do caminho: não precisa deles.',
				dica: 'Na sala comprida, não entre no 206,249 nem no 177,265, que volta ao primeiro trecho. Nas salas do 25, do 26 e do 27, o portal colado na chegada também volta.' },
			{ t: 'Terceiro trecho: Tito e Pumba', m: 8, p: [[111, 298, '28', 'go', 'u'], [264, 291, 'Tito', 'mob', 'd'], [95, 287, 'Chega aqui, 29 árvore', 'go', 'd'], [294, 293, '30', 'go', 'd'], [308, 327, '31', 'go', 'r'], [309, 165, 'Pumba', 'mob', 'r'], [324, 325, '32 árvore', 'go', 'u']],
				d: 'O 28 e dois colados levam a Tito the Flipper. Volte pelo colado e atravesse até a árvore dele (29). Depois, 30, um colado e o 31, também colado, até Diligent Pumba. Volte pelo colado e suba a sala até a árvore dele (32).',
				dica: 'Nessa sala do 30, não entre no 326,275: ele volta ao segundo trecho. Na volta de Pumba, o portal colado é o 30 de novo: passe por ele e suba.' },
			{ t: 'Tete e os 13 jardineiros', m: 9, p: [[95, 328, '33', 'go', 'u'], [344, 123, '34', 'go', 'd'], [277, 343, 'Tete', 'mob', 'u'], [256, 313, '35', 'go', 'd'], [321, 133, '13 jardineiros', 'mob', 'u'], [280, 344, '36 árvore', 'go', 'l']],
				d: 'Siga um colado, o 33 e dois colados até o 34, também colado: Carefree Tete está na chegada. Derrube, desça ao 35 e siga um colado. Mate os 13 jardineiros juntos na sala seguinte, saia pelo colado e corte a árvore de Tete (36).',
				dica: 'Não saia da sala dos 13 com algum vivo: a última árvore exige todos mortos, e a volta é longa. Na sala da árvore 36, o portal colado na chegada volta para eles.' },
			{ t: 'A última árvore', m: 9, p: [[95, 328, '37', 'go', 'u'], [346, 120, 'Chega aqui', 'go', 'l'], [317, 89, '38', 'go', 'd'], [345, 186, 'The Gardeners\' Tree', 'go', 'u']],
				d: 'O caminho recomeça igual: um colado, o 37 e dois colados. Desta vez, em vez do portal ao lado, desça até o 38. Siga um colado e, na última sala, vá ao canto direito e corte The Gardeners\' Tree. O portal dela sai em bif_fild02, já do lado de Mora.',
				dica: 'Guarde 2 Mysterious Seeds: usar uma leva a bif_fild01, e a flor gigante de lá (38,374), com "Observe the reaction.", gasta a outra e joga você em bif_fild02. Nas próximas vezes não precisa do labirinto para chegar a Mora.' }
		],
		chefes: new Map([
			[2131, { papel: 'O dragão roxo errante', fases: [75, 50, 40, 30, 3], resumo: 'Na tela o nome é Wandering Purple Dragon. Está em um destes pontos: 268,183, 65,278, 182,263, 194,350, 77,240 ou 147,261, o único fora do caminho.', golpes: [
				['Full Heal', 'Se apanhar de quem ele não alcança, pode recuperar todo o HP depois de 20 segundos de conjuração.', 'Fique onde ele chega em você, ou derrube antes de a barra terminar.', 1],
				['Hell\'s Judgement', 'Abaixo de 50%, fere todos em 14 células, depois de 7 segundos de conjuração.', 'Viu a barra longa, termine a luta ou saia de perto.', 2],
				['Earthquake', 'Abaixo de 30%, um tremor em 5 células, com 10 segundos de conjuração.', 'Dá tempo de sair andando.', 2],
				['Wide Petrify e Wide Sleep', 'Petrifica ou põe para dormir quem está colado nele.', 'Imunidade a pedra e sono, ou lute de longe.', 1],
				['Magic Mirror', 'Por 30 segundos, 1 em cada 5 magias volta para quem lançou.', 'Quem usa magia muito forte espera o efeito passar.', 1]] }]
		]),
		premios: [
			['Nas flores pelo chão', [[12561, '49 flores, 1 em cada; passe o mouse para achar']]],
			['Uma vez, de Loki e Nydhogg em Mora', [[2568, '1 para você'], [2858, '1 para você, e 400 mil de EXP']]]
		],
		troca: ['A história do dragão', 'Antes de tudo, fale com o Mysterious Young Man da entrada ("Yes, I do."). Com o dragão morto, ele espera em 183,304. Depois, em Mora, fale com a Flower Smelling Lady (46,152) e o Sharp Eyed Man (48,152). Cada um faz a sua.', [2568, 2858]]
	},
	6: {   // npc/re/instances/MalangdoCulvert.txt
		frase: 'Dez canos entupidos, um relógio e um peixe pré-histórico.',
		historia: [
			'Debaixo de Malangdo há um depósito de lembranças e coisas de luxo. Um tremor na ilha abriu vazamentos, a água do mar entrou e trouxe os bichos junto.',
			'Missing, que cuidava do lugar, virou faxineiro. Está tão surrado pelos invasores que perdeu tufos de pelo, e aceita ajuda de quem oferecer.',
			'A tarefa é desentupir canos antes que as algas tomem tudo. No fim, algo bem maior sobe do fundo: um Coelacanth.'
		],
		antes: [['warn', 'Fale com Missing uma vez antes', 'Sem isso a porta não abre para você: "Are you ok?", "I will help if possible...", "Open the memo.". Cada pessoa do grupo faz a sua e leva o próprio Sea God\'s Call.']],
		mapas: [['1@pump', 'O cano comum', 160, 24, 66, 70, 0, 20], ['2@pump', 'O cano difícil', 160, 34, 38, 93, 0, 0]],
		etapas: [
			{ t: 'Diga a senha e entre', m: 0, p: [[63, 98, 'Você chega', 'go', 'd'], [63, 100, 'Missing', 'npc', 'u']],
				d: 'O líder escolhe a senha, "Aragam insulted me.", para reservar. Depois fala de novo e escolhe "Enter the Culvert.". Os outros escolhem "Enter Culvert".',
				dica: 'Se a sua espera acabou de vencer, a primeira conversa só libera você. Fale mais uma vez.' },
			{ t: 'Escolha a dificuldade', m: 0, p: [[63, 100, 'Missing', 'npc', 'u'], [84, 105, 'Missing ou portal', 'go', 'u']],
				d: 'Só o líder. Para o comum: "I\'m pretty good at delivering bread." e "As you wish~", e Missing vai para 84,105. Para o difícil: "I know how to fight." e "Sure, I\'m prepared already~", e ali se abre um portal para o outro mapa.',
				dica: 'O difícil vale mais: o chefe pode deixar Sea God\'s Wrath e a tarefa semanal paga 5 em vez de 1.' },
			{ t: 'Comum: desentupa os canos', m: 0, p: [[84, 105, 'Missing', 'npc', 'd'], [36, 111, 'Cano', 'loot', 'u'], [68, 124, 'Cano', 'loot'], [80, 114, 'Cano', 'loot', 'u'], [40, 80, 'Cano', 'loot'], [75, 80, 'Cano', 'loot'], [58, 101, 'Cano e algas', 'loot']],
				d: 'O líder fala com Missing: "Yes, I see them." e "Let\'s start!". São 10 rodadas de 50 segundos. Em cada uma abre 1 destes 6 canos, com 6 a 18 bichos em volta: clique nele e fique 10 segundos parado.',
				dica: 'Um ponto amarelo no minimapa mostra o cano por 15 segundos. Levar dano cancela a limpeza: limpe os bichos antes de clicar, ou um segura e outro limpa.' },
			{ t: 'Difícil: os mesmos 10, mais rápido', m: 1, p: [[39, 88, 'Missing', 'npc', 'r'], [53, 114, 'Cano', 'loot'], [79, 109, 'Cano', 'loot'], [114, 114, 'Cano', 'loot'], [62, 96, 'Cano', 'loot'], [98, 98, 'Cano', 'loot'], [57, 70, 'Cano', 'loot'], [81, 63, 'Cano', 'loot'], [100, 74, 'Cano', 'loot']],
				d: 'São 10 rodadas de 40 segundos, 15 segundos parado em cada cano e de 12 a 18 bichos por vez. Há mais dois canos possíveis no sul, em 47,49 e 115,50.',
				dica: 'Aqui o minimapa não mostra o cano: espalhem-se e procurem o grupo de bichos. Sword Fish só sente magia, e Anolian só sente golpe físico.' },
			{ t: 'Se as algas passarem de 5', m: 0, p: [[84, 105, 'Missing', 'npc', 'd'], [58, 102, 'Algas', 'mob', 'u']],
				d: 'Cada cano que ninguém limpa a tempo vira uma alga, e com 6 algas a limpeza acaba. Vocês não são expulsos: o líder fala com Missing no mesmo lugar, escolhe "Okay, let\'s start again!" e as 10 rodadas recomeçam.',
				dica: 'Dá para perder até 5 canos e ainda chegar ao chefe. Não tente matar a alga: são 100 mil de HP, 1 por acerto.' },
			{ t: 'Chefe: Coelacanth', m: 0, boss: true, p: [[60, 100, 'Aparece em qualquer lugar', 'boss', 'u'], [84, 105, 'Missing', 'npc', 'd']],
				d: 'Ele vem 20 segundos depois da inspeção final: uns 9 minutos após o começo no comum, 7 e meio no difícil. Leia o aviso: "Something big" é o que ignora magia, "Something savage" é o que ignora golpe físico.',
				dica: 'Contra o ataque errado, cada acerto tira 1 de HP: leve os dois tipos de dano. A tarefa semanal sorteia um dos dois Coelacanths, e se vier o outro ela não conta.' },
			{ t: 'Troféus e saída', m: 0, p: [[58, 103, 'Prêmios no chão', 'loot', 'u'], [32, 100, 'Portal para Malangdo', 'go', 'd']],
				d: 'Até 10 prêmios se espalham pelo chão da sala. Junte tudo e saia pelo portal do lado oeste: 32,100 no comum e 38,100 no difícil.',
				dica: 'No difícil, os prêmios caem só na metade oeste e norte do mapa, entre 40 e 77 de x e 87 e 120 de y.' }
		],
		chefes: new Map([
			[2188, { papel: 'Comum: "Something big"', fases: [30], resumo: 'Weird Coelacanth ignora magia: cada magia tira 1. Use golpe físico, de perto ou de longe. Metade das vezes vem ele, metade o Gloomy.', golpes: COELACANTH_FACIL }],
			[2187, { papel: 'Comum: "Something savage"', fases: [30], resumo: 'Gloomy Coelacanth ignora golpe físico de perto e de longe: cada um tira 1. Só magia fere de verdade.', golpes: COELACANTH_FACIL }],
			[2189, { papel: 'Difícil: "Something big"', fases: [80, 30, 20], resumo: 'Mutant Coelacanth ignora magia. É o que mais deixa Sea God\'s Wrath.', golpes: COELACANTH_DIFICIL }],
			[2190, { papel: 'Difícil: "Something savage"', fases: [80, 30, 20], resumo: 'Violent Coelacanth ignora golpe físico de perto e de longe. Só magia fere de verdade.', golpes: COELACANTH_DIFICIL }]
		]),
		premios: [
			['No chão, comum (até 10 sorteios)', [[12636, 'quase 4 em cada 5'], [12615, '8% por sorteio'], [12621, '8% por sorteio'], [12620, '3% por sorteio'], [12623, '3% por sorteio']]],
			['No chão, difícil (até 10 sorteios)', [[12615, '40% por sorteio'], [12621, '20% por sorteio'], [12620, '20% por sorteio'], [12619, '10% por sorteio'], [12623, '10% por sorteio']]],
			['De Madeca, pelas tarefas de Albo', [[6419, 'diária comum: 2, por 20 de um bicho'], [6418, 'diária difícil: 1, por 30 de um bicho'], [6423, 'semanal: 1 no comum, 5 no difícil']]]
		],
		troca: ['Moedas e tarefas', 'Antes de entrar, pegue as 4 tarefas com Albo (mal_in01 172,28) e receba de Madeca, ao lado, antes das 4 h do prazo. Mayomayo (malangdo 213,167) encanta armas pelas moedas; com A Grade ou Sea God\'s Wrath você escolhe o tipo.', [6418, 6419, 6423]]
	},
	7: {   // npc/re/instances/OctopusCave.txt
		frase: 'Corte os quatro tentáculos e o polvo vem tirar satisfação.',
		historia: [
			'Na caverna de Malangdo, tentáculos saíram de um buraco e tentaram levar a Starfish mais querida do lugar. A outra Starfish tapou a entrada com tábuas.',
			'O dono dos tentáculos é um polvo inconveniente, que passa a luta reclamando da vida. Ele fechou os portões e mandou os filhotes na frente.'
		],
		antes: [['warn', 'Cada um leva o seu espeto', 'O Octopus Hunting Skewer é conferido na hora de abrir e também na de entrar, pessoa por pessoa.']],
		mapas: [['1@cash', 'O centro', 400, 176, 78, 44, 80, 0], ['1@cash', 'Ala sudoeste', 400, 10, -4, 148, 80, 0], ['1@cash', 'Ala noroeste', 400, 52, 82, 116, 80, 0], ['1@cash', 'Ala nordeste', 400, 214, 92, 130, 80, 0], ['1@cash', 'Ala sudeste', 400, 242, 8, 138, 80, 0], ['1@cash', 'O fundo da caverna', 400, 166, 156, 66, 80, 0]],
		etapas: [
			{ t: 'Abra o portão e escolha uma ala', m: 0, p: [[199, 99, 'Você chega', 'go', 'd'], [193, 82, 'Sudoeste', 'go', 'd'], [187, 99, 'Noroeste', 'go', 'u'], [209, 100, 'Nordeste', 'go', 'u'], [209, 83, 'Sudeste', 'go', 'd'], [198, 116, 'Portão do chefe', 'go', 'd']],
				d: 'O líder escolhe "Ask to open the gate." com a Starfish. Cada um clica na Weird Entrance, ao lado, e escolhe "Go in.". Do centro saem quatro alas, com um tentáculo no fim de cada uma.',
				dica: 'A ordem não importa. Grupo de quatro pode mandar um por ala. Quem morrer entra de novo pela Weird Entrance.' },
			{ t: 'Tentáculo do sudoeste', m: 1, p: [[151, 48, 'Você chega', 'go', 'r'], [136, 33, 'Filhotes', 'mob', 'd'], [70, 34, 'Filhotes', 'mob', 'u'], [40, 77, 'Filhotes', 'mob', 'l'], [20, 114, 'Octopus Leg', 'boss', 'd'], [16, 117, 'Volta ao centro', 'go', 'u']],
				d: 'Siga o corredor para oeste e depois para cima. O tentáculo está no fim, com 500 mil de HP. Não precisa matar os filhotes do caminho.',
				dica: 'Ao chegar no tentáculo, 6 filhotes aparecem 5 segundos depois. O portal de volta abre 30 segundos após a sua chegada, ou antes se não sobrar filhote na ala.' },
			{ t: 'Tentáculo do noroeste', m: 2, p: [[148, 128, 'Você chega', 'go', 'u'], [125, 95, 'Filhotes', 'mob', 'u'], [75, 105, 'Filhotes', 'mob', 'l'], [96, 182, 'Filhotes', 'mob', 'd'], [88, 190, 'Octopus Leg', 'boss', 'l'], [77, 193, 'Volta', 'go', 'r']],
				d: 'Desça, siga para oeste e suba até o fim. O tentáculo está em 88,190, e o portal de volta abre um pouco à esquerda dele.',
				dica: 'São 32 filhotes no caminho, e 5 deles esperam em 96,182, logo antes do tentáculo.' },
			{ t: 'Tentáculo do nordeste', m: 3, p: [[250, 111, 'Você chega', 'go', 'd'], [302, 106, 'Filhotes', 'mob', 'd'], [292, 187, 'Filhotes', 'mob', 'r'], [307, 215, 'Octopus Leg', 'boss', 'r'], [312, 214, 'Volta', 'go', 'l']],
				d: 'Siga para leste e suba até o fim. É a ala mais curta e com menos filhotes, 22 no caminho.',
				dica: 'No meio da subida, perto de 299,144, pode vir uma emboscada com um Deep Sea Marse disfarçado, de 120 mil de HP.' },
			{ t: 'Tentáculo do sudeste', m: 4, p: [[252, 46, 'Você chega', 'go', 'u'], [322, 31, 'Filhotes', 'mob', 'd'], [365, 59, 'Filhotes', 'mob', 'r'], [366, 110, 'Filhotes', 'mob', 'r'], [372, 131, 'Octopus Leg', 'boss', 'r'], [370, 139, 'Volta ao centro', 'go', 'u']],
				d: 'Siga para leste e depois suba até o fim. É a ala mais longa e com mais filhotes, 34 no caminho.',
				dica: 'Quando o último dos quatro tentáculos cai, todo mundo é levado ao centro na hora, esteja onde estiver.' },
			{ t: 'Chefe: Giant Octopus', m: 5, boss: true, p: [[210, 172, 'Você chega', 'go', 'r'], [199, 188, 'Giant Octopus', 'boss', 'u'], [190, 208, 'Saída', 'go', 'u']],
				d: 'No centro, entre pelo portão do norte (198,116). O polvo está no fundo da caverna, com 500 mil de HP. Com ele morto, os reforços somem e abre a saída: escolha "Yes!".',
				dica: 'A cada 10 segundos ele chama mais um tentáculo de 500 mil de HP ou 5 filhotes. Gaste tudo nele, não nos reforços.' }
		],
		chefes: new Map([
			[2193, { papel: 'Um em cada ala, mais os do chefe', fases: [], resumo: 'Não sai do lugar. Quatro no mapa abrem o portão do chefe, e o polvo continua chamando outros durante a luta.', golpes: [
				['Seis males em volta', 'Silêncio, gelo, sono, atordoamento, maldição e sangramento em quem está a até 2 células.', 'Bata de 3 células ou mais, ou leve imunidade.', 1],
				['Emboscada', 'Quem chega perto chama 6 filhotes de 6 mil de HP, 5 segundos depois.', 'Um golpe em área resolve.', 1]] }],
			[2194, { papel: 'O polvo inconveniente', fases: [20], resumo: 'Na tela o nome é Disgusting Octopus. Tem pouco HP, mas os golpes em área começam logo.', golpes: [
				['Hell\'s Judgement', 'Fere todos em 14 células, com meio segundo de conjuração, a luta inteira.', 'Entre com HP cheio e derrube rápido. É o que mais mata aqui.', 2],
				['Earthquake', 'Abaixo de 20%, um tremor em 13 células a cada 25 segundos, com 1 segundo de conjuração.', 'Guarde o golpe mais forte para passar direto por esse pedaço.', 2],
				['Reforços', 'A cada 10 segundos, um tentáculo novo ou 5 filhotes.', 'Ignore: somem quando ele cai.', 1],
				['Pulse Strike', 'Empurra e fere quem está a até 7 células.', 'Volte logo para perto, ou lute de longe.', 1],
				['Frost Diver e Frost Nova', 'Congela de longe e em volta.', 'Imunidade a congelamento.', 1]] }]
		]),
		premios: []
	},
	8: {   // npc/re/instances/BangungotHospital.txt
		frase: 'O segundo andar que a enfermeira prefere manter trancado.',
		historia: [
			'O hospital de Port Malaya tem um segundo andar onde os mortos não descansam. A enfermeira Las parecia pedir ajuda, mas era Bangungot disfarçada.',
			'Bangungot é mais praga do que monstro: vive da dor dos pacientes e arrasta quem a enfrenta para dentro do próprio pesadelo.',
			'A verdadeira enfermeira, Maenne, cuida do que não é natural em hospitais. Ela abre a porta, e o resto é com você.'
		],
		antes: [['warn', 'Na primeira visita, quem sai não volta', 'Maenne fecha a porta por 7 dias, mesmo sem vitória. Se morrer, espere ser ressuscitado. Nas visitas seguintes dá para entrar de novo.']],
		mapas: [['1@ma_h', 'As enfermarias', 200, 28, 114, 84, 0, 0], ['1@ma_h', 'A sala de Bangungot', 200, 98, 126, 60, 0, 0], ['1@ma_h', 'O pesadelo', 200, 28, 0, 128, 0, 0]],
		etapas: [
			{ t: 'Peça para subir', m: 0, p: [[40, 157, 'Você chega', 'go', 'd'], [45, 157, 'Mangkukulam', 'mob', 'l']],
				d: 'O líder fala com a Nurse em ma_dun01 e escolhe "Prepare to enter the second floor.". Depois, cada um escolhe "Enter the second floor.". Dê uns passos: o primeiro inimigo aparece na sua frente.',
				dica: 'Nada mais acontece enquanto esse primeiro não cair.' },
			{ t: 'As seis enfermarias', m: 0, p: [[51, 172, '1', 'mob', 'u'], [51, 138, '2', 'mob', 'd'], [72, 172, '3', 'mob', 'u'], [74, 140, '4', 'mob', 'd'], [96, 175, '5', 'mob', 'u'], [95, 139, '6', 'mob', 'd'], [105, 157, 'Porta da sala', 'go', 'd']],
				d: 'Os inimigos aparecem numa enfermaria por vez, alternando em cima e embaixo do corredor. Limpe uma e vá para a próxima. São 19 ao todo: 2, 2, 3, 3, 4 e 5.',
				dica: 'Só um lugar tem inimigos de cada vez. Quando a 6 fica limpa, a porta no fim do corredor abre em 3 segundos.' },
			{ t: 'Chefe: Bangungot', m: 1, boss: true, p: [[116, 157, 'Você chega', 'go', 'd'], [143, 158, 'Bangungot', 'boss', 'u']],
				d: 'Tem 1,5 milhão de HP. Quando alguém entra na sala, começa a contagem: 1 minuto depois, todos ali são puxados para o pesadelo. Derrube antes disso e você pula a etapa seguinte.',
				dica: 'Leve a luta para o centro da sala (131,157). É lá que nasce o pilar, e você vai precisar bater nele na hora.' },
			{ t: 'Se for puxado: o pesadelo', m: 2, p: [[117, 63, 'Você cai aqui', 'go', 'd'], [104, 63, 'Porta', 'go', 'u'], [50, 80, '1: Moaning, Screaming', 'mob', 'u'], [52, 48, '2: Pain, Passed Out', 'mob', 'd'], [72, 78, '3: Nightmare, Sick', 'mob', 'd'], [74, 48, '4: Horrified, Sorrow', 'mob', 'u'], [95, 80, '5: Suffering, Wriggling', 'mob', 'l'], [94, 46, '6: Cold Sweat, Howling', 'mob', 'l']],
				d: 'Uns 10 segundos depois, um paciente grita na tela. O nome dele diz a enfermaria: corra até lá e mate os 7 inimigos. Com todos mortos, uns 10 segundos depois vocês voltam à sala.',
				dica: 'A Bangungot do pesadelo (131,62) não perde vida: ignore. Se não der tempo, vocês voltam assim mesmo cerca de 1 minuto depois, mas ela ganha Manananggals de ajuda.' },
			{ t: 'O pilar: 250 acertos em 30 segundos', m: 1, boss: true, p: [[131, 157, 'Pillar of Spirit', 'boss', 'u']],
				d: 'Quando Bangungot cai, o Pillar of Spirit nasce no centro. Ele tem 250 de HP e perde 1 por acerto. Se durar 30 segundos, Bangungot volta inteira e a luta recomeça.',
				dica: 'O pilar é a morte que conta para a missão. Dano não adianta: troque para a skill de mais acertos ou para a arma mais rápida, e batam todos juntos.' },
			{ t: 'Saia e fale com a enfermeira', m: 0, p: [[100, 157, 'Volta ao corredor', 'go', 'd'], [35, 156, 'Saída', 'go', 'd']],
				d: 'Volte pela porta da sala (112,157) e atravesse o corredor até a saída, onde você chegou. Lá fora, fale de novo com a Nurse de ma_dun01 para receber.',
				dica: 'Na primeira vez, quem recebe você é a enfermeira na frente do hospital (malaya 55,72). O prêmio abaixo vale das próximas visitas em diante.' }
		],
		chefes: new Map([
			[2317, { papel: 'A praga do hospital', fases: [90, 30], resumo: 'A luta tem duas mortes: a dela e a do pilar. Só a do pilar encerra.', golpes: [
				['O pesadelo', 'Um minuto depois de alguém entrar na sala, puxa todos para a cópia sombria do hospital.', 'Derrube antes, ou limpe a enfermaria do paciente que gritou.', 1],
				['Volta pelo pilar', 'Se o Pillar of Spirit durar 30 segundos, ela renasce com o HP cheio.', '250 acertos, não dano. Guarde a skill de muitos acertos.', 1],
				['Lord of Vermilion e Meteor Storm', 'Magias em área, no nível 21 e no 11. Os meteoros vêm abaixo de 90%.', 'Resistência a Wind e Fire, e não fiquem todos no mesmo lugar.', 2],
				['Dispell', 'Tira as bênçãos do alvo a cada 30 segundos.', 'Refaça só o essencial.', 1],
				['Fúria', 'Abaixo de 30%, bate mais forte e mais rápido.', 'Guarde o dano para passar rápido por esse pedaço.', 2]] }]
		]),
		premios: [
			['Da Nurse, em cada visita depois da primeira', [[6499, '7 para você, e 500 mil de EXP']]],
			['Do Pillar of Spirit', [[6499, 'sempre 1, às vezes 2'], [6524, 'às vezes'], [6517, 'às vezes'], [2491, 'menos comum'], [2169, 'raro']]]
		],
		troca: ['Para que serve o Ancient Grudge', MALAYA_TROCA, [6499, 6524, 2492, 2911]]
	},
	9: {   // npc/re/instances/BuwayaCave.txt
		frase: 'O jacaré gigante que engole gente e guarda no estômago.',
		historia: [
			'Os moradores de Port Malaya começaram a sumir. O rastro leva a uma caverna na mata, onde vive Buwaya, um jacaré gigante.',
			'Soldados e mercenários já foram atrás dele e nenhum terminou o serviço. Ele não mata as vítimas: guarda todas na sua "caixa do tesouro", a própria barriga.'
		],
		antes: [['warn', 'Saiu, não volta no mesmo dia', 'O portão recusa quem já entrou até as 4 h. Se morrer, espere ser ressuscitado em vez de voltar para a cidade.']],
		mapas: [['1@ma_c', 'A caverna', 152, 22, 18, 112, 2, 0], ['1@ma_c', 'Dentro da barriga', 152, 24, 102, 20, 2, 0]],
		etapas: [
			{ t: 'Peça passagem ao guarda', m: 0, p: [[35, 57, 'Você chega', 'go', 'd'], [45, 59, 'Ovos novos', 'mob', 'l']],
				d: 'O líder fala com o Guard em ma_fild02 e escolhe "I\'m here to hunt down Buwaya.". Cada um entra pela Cave Entrance (315,323), com "Enter.".',
				dica: 'O relógio de Buwaya começa quando o líder pede a passagem, não quando você entra. Entrem juntos e já com as bênçãos.' },
			{ t: 'Chefe: Buwaya', m: 0, boss: true, p: [[97, 74, 'Buwaya', 'boss', 'u'], [83, 91, 'Ovos', 'mob', 'u'], [115, 54, 'Ovos', 'mob', 'd'], [113, 100, 'Ovos', 'mob', 'l']],
				d: 'Siga para leste. Ele está no meio da caverna, com 4 milhões de HP. A cada 35 segundos ele avisa "I will put you in my treasure box!" e, 4 segundos depois, engole todo mundo que estiver na caverna.',
				dica: 'O puxão não alcança a entrada, a oeste do x 47. Quem estiver com Hiding ou Cloaking também escapa. Os ovos chocam Slaves que batem forte: não pare perto deles.' },
			{ t: 'Se for engolido: saia da barriga', m: 1, p: [[33, 112, 'Você cai aqui', 'go', 'l'], [29, 110, 'Morador 1', 'npc', 'd'], [36, 110, 'Morador 2', 'npc', 'd'], [30, 118, 'Weakness', 'mob', 'd'], [35, 118, 'Weakness', 'mob', 'l'], [33, 118, 'Saída', 'go', 'u']],
				d: 'Fale com o morador da esquerda e escolha "Get me outta here!!". Surgem dois Buwaya\'s Weakness na parede de cima: quebre os dois e a saída abre entre eles.',
				dica: 'A cada 2 segundos você perde 10% do HP e do SP, sangra e se envenena: não demore. Cada ponto fraco tem 20 de HP e perde 1 por acerto. Eles somem depois de uns 30 segundos: se isso acontecer, fale com o morador de novo.' },
			{ t: 'As cópias de Buwaya', m: 0, p: [[77, 94, 'Cópia', 'mob', 'l'], [117, 94, 'Cópia', 'mob', 'r'], [77, 54, 'Cópia', 'mob', 'd'], [117, 54, 'Cópia', 'mob', 'd']],
				d: 'Depois do aviso "This is...MY...Deadly... ATTACK!", nascem quatro Buwayas pequenos nos cantos, com 30 mil de HP cada. A primeira leva vem 65 segundos depois de o líder pedir a passagem.',
				dica: 'Matar as cópias faz a próxima leva chegar mais cedo. Elas somem sozinhas em 40 segundos, e todas somem quando o verdadeiro cai.' },
			{ t: 'Volte à entrada', m: 0, p: [[28, 57, 'Saída', 'go', 'u']],
				d: 'Com Buwaya morto, a saída abre onde você chegou: passe por ela e escolha "Yes!". Os prêmios são só o que ele deixa no chão, então recolha antes.',
				dica: 'Quem estava na barriga ainda precisa quebrar os dois pontos fracos para sair de lá.' }
		],
		chefes: new Map([
			[2319, { papel: 'O jacaré que engole gente', fases: [80, 30], resumo: 'Fica no centro da caverna. Rápido o bastante, você o derruba entre um puxão e outro.', golpes: [
				['Engolir', 'Avisa "I will put you in my treasure box!" e engole todos na caverna 4 segundos depois. Repete a cada 35 segundos.', 'Quem está com Hiding ou Cloaking não é engolido, nem quem está na entrada. Se foi, siga a etapa da barriga.', 2],
				['Storm Gust e Lord of Vermilion', 'As duas no nível alto, 10 e 21, com meio segundo de conjuração.', 'Imunidade a congelamento é o mais importante. Resistência a Wind ajuda.', 2],
				['Dragon Fear', 'Em 14 células, pode atordoar, calar, confundir ou fazer sangrar.', 'Imunidade a atordoamento, e cura de status à mão.', 1],
				['Shield Reflect', 'Devolve parte do dano físico de perto por 5 minutos.', 'Quem bate muito forte de perto deve cuidar do próprio HP.', 2],
				['Heal', 'Abaixo de 30%, cura-se a cada 5 segundos e fica mais forte.', 'Guarde o melhor golpe para esse pedaço.', 1]] }]
		]),
		premios: [],
		troca: ['Para que serve o Ancient Grudge', MALAYA_TROCA, [6499, 6525, 2591, 2907]]
	},
	10: {   // npc/re/instances/BakonawaLake.txt
		frase: 'A serpente que quer engolir a lua, e o jeito de atrapalhar.',
		historia: [
			'Bakonawa é uma serpente gigante que vive no fundo de um lago em Port Malaya. Quando desperta, tenta engolir a lua.',
			'O ponto fraco dela é o barulho: caldeirões e gongos na margem quebram a concentração do monstro.',
			'Taho sabe descer o penhasco e sabe a isca certa, o Albopal. Lutar é com você: ele torce atrás de uma pedra.'
		],
		antes: [
			['warn', 'Saiu, não volta na mesma semana', 'A corda serve uma vez para cada pessoa. Se morrer, espere ser ressuscitado.'],
			['warn', 'Leve uma skill de muitos acertos', 'A segunda parte pede 800 acertos em 5 minutos, e nela a força não conta.'],
			['info', 'Entre leve', 'Taho não atende quem tem menos de 1.000 de peso livre, nem na entrada nem na hora do prêmio.']
		],
		mapas: [['1@ma_b', 'O lago', 200, 24, 18, 108, 0, 20]],
		etapas: [
			{ t: 'Desça pela corda', m: 0, p: [[64, 51, 'Você chega', 'go', 'l'], [62, 52, 'Taho', 'npc', 'r']],
				d: 'O líder fala com Taho no alto do penhasco e escolhe "Please weave a rope.". Depois, cada um escolhe "Now I will go down.". Lá embaixo, o líder fala com Taho de novo: "Let\'s do it!".',
				dica: 'Bakonawa aparece na hora em que o líder responde. Faça as bênçãos antes; o resto do grupo já pode esperar no píer.' },
			{ t: '1ª parte: Bakonawa', m: 0, boss: true, p: [[78, 83, 'Bakonawa', 'boss', 'u'], [78, 77, 'Píer', 'go', 'd'], [62, 52, 'Taho', 'npc', 'r']],
				d: 'Ela não sai do lago. Lute do píer, em frente a ela, no centro da margem. Você tem 10 minutos para tirar os 3,3 milhões de HP.',
				dica: 'A cada aviso de tempo, monstros invisíveis podem surgir em 9 pontos da margem e soltar Meteor Storm e Storm Gust por 45 segundos. Com alguém no píer (76 a 79, 76 a 81) na hora do aviso, eles não vêm.' },
			{ t: '2ª parte: caldeirões e gongos', m: 0, p: [[60, 98, 'Caldron', 'mob', 'r'], [58, 104, 'Gong', 'mob', 'u'], [95, 98, 'Caldron', 'mob', 'l'], [97, 104, 'Gong', 'mob', 'u'], [78, 85, 'Não ataque', 'boss', 'u'], [78, 77, 'Píer', 'go', 'd']],
				d: 'Em 15 segundos, quatro objetos surgem nas duas pontas da margem. Quebre os quatro em 5 minutos: cada um tem 200 de HP e perde 1 por acerto. Bakonawa fica no lago, mas não precisa apanhar.',
				dica: 'Divida o grupo, metade em cada lado. Sozinho, faça um lado inteiro e corra para o outro: são uns 70 passos. Ela não alcança as pontas.' },
			{ t: '3ª parte: Bakonawa enfurecida', m: 0, boss: true, p: [[78, 83, 'Bakonawa', 'boss', 'u'], [78, 74, 'Puppets', 'mob', 'd']],
				d: 'Dez segundos depois do último objeto, ela volta inteira e com mais magias. São mais 10 minutos, no mesmo lugar da primeira parte.',
				dica: 'Depois de 2 minutos, Bakonawa\'s Puppets de 195 mil de HP nascem atrás de você: 10 no começo e mais a cada minuto. Termine antes disso.' },
			{ t: 'Se o tempo acabar', m: 0, p: [[62, 52, 'Taho', 'npc', 'r']],
				d: 'Bakonawa foge, mas ninguém é expulso. O líder fala com Taho e escolhe "Of course! We cannot stand back now!".',
				dica: 'A luta volta para a 1ª parte, mesmo que vocês tenham perdido na terceira.' },
			{ t: 'O baú e a volta', m: 0, p: [[78, 74, 'Treasure Box', 'loot', 'd'], [62, 52, 'Taho', 'npc', 'r']],
				d: 'O Bakonawa Treasure Box aparece na margem: bata 5 vezes nele e junte o que cair. Só depois fale com Taho, que entrega o seu prêmio e leva você embora na mesma conversa.',
				dica: 'Cada um fala com Taho por si. Fique perto dela na hora da morte: é isso que conta para o seu prêmio.' }
		],
		chefes: new Map([
			[2320, { papel: 'A que engole a lua', fases: [80, 30], resumo: 'Você a derruba duas vezes, com 3,3 milhões de HP em cada uma. A segunda versão tem o dobro de golpes. Ela alcança 10 células sem sair do lago.', golpes: [
				['Os invisíveis da margem', 'A cada aviso de tempo, chuva de meteoros e gelo em pontos da margem.', 'Alguém fica no píer quando o aviso aparece. Se já vieram, saia da área.', 2],
				['Meteor Storm', 'Magia em área no nível 11, nas duas lutas.', 'Saia dos meteoros e volte. Resistência a Fire ajuda.', 2],
				['Storm Gust e Lord of Vermilion', 'Só na segunda versão, nos níveis 10 e 21.', 'Imunidade a congelamento antes da 3ª parte.', 2],
				['Dragon Fear', 'Só na segunda, abaixo de 80%: atordoa, cala, confunde ou faz sangrar em 14 células.', 'Imunidade a atordoamento e cura de status.', 1],
				['Shield Reflect', 'Só na segunda: devolve parte do dano físico de perto.', 'Quem bate muito forte de perto deve cuidar do próprio HP.', 2],
				['Heal', 'Abaixo de 30%, cura-se a cada 5 segundos e bate mais forte.', 'Guarde o melhor golpe para o fim.', 1]] }]
		]),
		premios: [
			['De Taho, para cada um', [[6499, '7, e 100 mil de EXP de job']]],
			['No Bakonawa Treasure Box, para o grupo', [[6499, 'sempre 1, às vezes 2'], [6523, 'às vezes'], [6516, 'às vezes'], [15051, 'menos comum'], [2169, 'raro']]]
		],
		troca: ['Para que serve o Ancient Grudge', MALAYA_TROCA, [6499, 6523, 15052, 2910]]
	},
	11: {   // npc/re/instances/WolfchevLaboratory.txt e merchants/bio4_reward.txt
		frase: 'Treze experiências acordaram, e só uma se levanta a cada visita.',
		historia: [
			'Wolfchev, cientista demitido da Rekenber, continuou sozinho as experiências com gente no fundo do laboratório de Lighthalzen. Encurralado, ele apertou um botão, e as cobaias acordaram.',
			'Elas não obedecem mais a ninguém e atacam até o criador. As que andam pelos corredores estão ligadas a treze criaturas chefes, uma por classe, trancadas no laboratório dele.',
			'Agora é Wolfchev quem pede socorro: derrube as treze e o resto para. Só que elas se regeneram, e ele não sabe por quê.'
		],
		antes: [
			['warn', 'O prêmio pede os 13 chefes', 'Cada visita sorteia um deles. Wolfchev só paga quem já derrubou os treze, somando todas as visitas.'],
			['warn', 'Aceite as 13 missões antes', 'Só conta o chefe morto depois que você aceitou a ajuda ("Why not"). Refaça isso depois de cada prêmio.'],
			['info', 'Giacomo só fala do laboratório a quem fez "The Enterprise"', 'É a quest dos espíritos de Lighthalzen.'],
			['info', 'Deixe 100 de peso livre', 'Researcher, entrada e prêmio recusam quem está carregado.']
		],
		mapas: [['1@lhz', 'Laboratório 1', 200, 28, 141, 36], ['1@lhz', 'Laboratório 2', 200, 130, 23, 45], ['1@lhz', 'Laboratório 3', 200, 61, 21, 45], ['1@lhz', 'Laboratório 4: os chefes', 200, 103, 91, 69]],
		etapas: [
			{ t: 'Fale com Wolfchev e entre', m: 0, p: [[45, 148, 'Você chega', 'go', 'd']],
				d: 'O Researcher é Wolfchev. Cada um escolhe "Going into the laboratory" e responde "Why not" para receber as 13 missões; na vez do líder, ele também abre a instância. Entrem pela Laboratory Entrance, com "Go inside".',
				dica: 'Na primeira conversa ele só conta a história e entrega as missões. Fale de novo para abrir.' },
			{ t: 'Laboratório 1: as cobaias', m: 0, p: [[45, 148, 'Você chega', 'go', 'd'], [42, 164, 'Cobaias', 'mob', 'u']],
				d: 'De 10 a 15 Starving Lab animals aparecem no norte da sala 7 segundos depois que a instância abre. Mate todos para o manual e as duas válvulas surgirem.',
				dica: 'Aqui não há segunda leva. Se faltar um, procure nos cantos do norte.' },
			{ t: 'Gire a válvula certa', m: 0, p: [[39, 168, 'Manual', 'loot', 'd'], [41, 172, 'Esquerda', 'npc', 'r'], [52, 172, 'Direita', 'npc', 'l'], [45, 173, 'Porta', 'go', 'u']],
				d: 'O líder lê o manual: ele diz se é a válvula esquerda ou a direita e em que ordem girar. São 4 giros. Se for a esquerda, escolha "Clockwise" nas quatro vezes. Se for a direita, siga a ordem do texto.',
				dica: 'Errou ou usou a outra válvula? A receita muda: leia o manual de novo antes de tentar.' },
			{ t: 'Laboratório 2: antes dos canos', m: 1, p: [[151, 29, 'Você chega', 'go', 'd'], [151, 47, '10 cobaias', 'mob'], [151, 64, 'Porta', 'go', 'u']],
				d: 'Oito segundos depois da chegada nascem 10 cobaias no meio da sala. Mate todas: a porta do norte abre assim que não sobrar nenhuma.',
				dica: 'Dois segundos depois delas, os canos soltam de 5 a 30 cobaias menores, que também precisam morrer. Derrube as 10 nesse intervalo e os canos nem chegam a abrir.' },
			{ t: 'Se demorar: as válvulas dos canos', m: 1, p: [[158, 46, '1', 'npc', 'l'], [138, 43, '2', 'npc', 'd'], [139, 54, '3', 'npc', 'u'], [145, 60, '4', 'npc', 'u'], [165, 51, '5', 'npc', 'l'], [137, 47, '6', 'npc', 'r'], [151, 64, 'Porta', 'go', 'u']],
				d: 'A cada 3 minutos a pressão sobe e válvulas soltam fumaça. O líder fecha uma delas, parado 20 segundos, em até 1 minuto. Novas levas de 16 a 20 cobaias vêm a cada 5 minutos.',
				dica: 'Na terceira explosão o sistema expulsa todos da sala, e a entrada fica fechada até a espera acabar. Matar tudo encerra o problema sem mexer em válvula.' },
			{ t: 'Laboratório 3: a sala das levas', m: 2, p: [[84, 28, 'Você chega', 'go', 'd'], [84, 58, '10 cobaias', 'mob'], [83, 62, 'Porta', 'go', 'u']],
				d: 'Doze segundos depois da chegada vêm 10 cobaias no norte. Mate as 10 e a porta atrás delas abre.',
				dica: 'Só vem outra leva se sobrar alguma viva depois de 3 minutos. Espere já encostado no norte.' },
			{ t: 'Chefe: um dos treze', m: 3, boss: true, p: [[137, 100, 'Você chega', 'go', 'd'], [123, 148, 'Tubos', 'boss'], [121, 119, 'Tubos', 'boss'], [152, 117, 'Tubos', 'boss'], [158, 142, 'Tubo', 'boss']],
				d: 'Espere 17 segundos de sussurros. Um dos treze tubos se abre, com a mesma chance para cada um, e o chefe sai ao lado dele.',
				dica: 'Todos chamam guarda-costas, 5 de cada vez, sempre que sobram 3 ou menos. Aos 30% de HP vêm mais 5 de uma vez.' },
			{ t: 'Fale com Wolfchev', m: 3, p: [[137, 156, 'Wolfchev', 'npc', 'd']],
				d: 'Ele aparece no fundo da sala quando o chefe cai. Com as 13 missões prontas, cada um recebe um prêmio sorteado. Sem elas, ele só oferece a saída: "Yes".',
				dica: 'Seyren, Eremes, Howard, Margaretha, Cecil e Kathryne também nascem em lhz_dun03; os outros sete, em lhz_dun04. Um por andar, 100 a 130 minutos depois do último morrer. Eles contam para as missões.' }
		],
		chefes: new Map([
			[1646, { papel: 'Lord Knight', fases: [70, 60, 40, 30, 10], resumo: 'Bate forte de perto e arremessa a lança em quem está longe. Abaixo de 60% passa a usar Spiral Pierce.', golpes: [
				['Spiral Pierce', 'Abaixo de 60%, 1 chance em 5 a cada ataque, com 5 segundos de recarga.', 'Quem fica na frente precisa de HP alto e cura constante.', 2],
				['Spear Boomerang', 'Parado, acerta alguém do grupo de longe.', 'Alguém encosta nele logo, para ele lutar de perto.', 1],
				['Troca de elemento', 'Vira Fire aos 70%, Holy aos 40% e Ghost aos 10%.', 'Tenha um segundo elemento de ataque à mão.', 1]] }],
			[1647, { papel: 'Assassin Cross', fases: [70, 40, 30, 10], resumo: 'O mais agressivo contra um alvo só. Some da vista de tempos em tempos.', golpes: [
				['Sonic Blow', 'Solta com frequência e, abaixo de 30%, sem recarga nenhuma.', 'Mantenha o HP cheio e acelere quando ele passar dos 30%.', 2],
				['Meteor Assault', 'Atinge todos em volta dele.', 'Quem ataca de longe fica longe.', 1],
				['Troca de elemento', 'Vira Wind aos 70%, Holy aos 40% e Ghost aos 10%.', 'Tenha um segundo elemento de ataque à mão.', 1]] }],
			[2238, { papel: 'Champion', fases: [30], resumo: 'A cada 10 segundos tenta um Asura Strike. Todo o resto da luta gira em torno dele.', golpes: [
				['Asura Strike', 'De perto, conjura por meio segundo e acerta um alvo só. Repete a cada 10 segundos.', 'Deixe na frente quem aguenta um golpe enorme. Fugir não basta: ele salta até você.', 2],
				['Pneuma', 'Levanta quando é atacado de longe: bloqueia ataque físico a distância.', 'Troque para magia ou leve a luta para fora da nuvem.', 1],
				['Heal', 'Cura a si e aos guarda-costas.', 'Bata sem parar.', 1]] }],
			[2236, { papel: 'Creator', fases: [30], resumo: 'Luta com frascos: ácido no alvo, fogo no chão e poções em si mesmo.', golpes: [
				['Acid Demonstration', 'A cada 10 segundos, meio segundo de conjuração e um golpe forte de longe.', 'Distância não protege: vá com o HP cheio.', 2],
				['Plantas', 'Se for atacado de longe ou virar alvo de magia, planta ajudantes em volta.', 'Lute colado nele.', 1],
				['Poções', 'Abaixo de 30% se cura, e cura ajudantes feridos.', 'Guarde o dano alto para o fim.', 1]] }],
			[2235, { papel: 'Paladin', fases: [30], resumo: 'O de mais HP. Devolve parte de cada golpe físico de perto e pune quem fica longe.', golpes: [
				['Reflect Shield', 'Sempre ligado: devolve 40% do dano físico de perto.', 'Não use seu golpe mais forte de perto com pouco HP. Magia e ataque de longe não voltam.', 2],
				['Grand Cross', 'Uma cruz de luz em volta dele, de surpresa, a cada 5 segundos.', 'Resistência a Holy ajuda quem fica ao lado.', 1],
				['Gloria Domini', 'Persegue quem foge com um golpe de longe, a cada 5 segundos.', 'Fugir não resolve: segure a posição.', 1]] }],
			[1651, { papel: 'High Wizard', fases: [70, 40, 30, 10], resumo: 'Enche a sala de magia em área, uma atrás da outra.', golpes: [
				['Storm Gust, Meteor e Vermilion', 'Começa com as três, com 1 segundo de conjuração cada, e repete a cada 10 a 20 segundos.', 'Espalhem-se e saiam da área. Imunidade a congelamento ajuda muito.', 2],
				['Ganbantein', 'Apaga magias postas no chão a cada 7 segundos.', 'Não conte com Safety Wall nem Pneuma.', 1],
				['Troca de elemento', 'Sorteia um elemento aos 70%, vira Holy aos 40% e Ghost aos 10%.', 'Se o dano cair, troque o elemento do ataque.', 1]] }],
			[1649, { papel: 'High Priest', fases: [90, 70, 40, 30, 10], resumo: 'Quase não ameaça ninguém, mas se cura o tempo todo. Vença com dano concentrado.', golpes: [
				['Heal', 'Cura a si e aos guarda-costas a luta inteira; abaixo de 10%, uma vez por segundo.', 'Guarde seu maior dano para os últimos 10%.', 1],
				['Pneuma e Safety Wall', 'Pneuma bloqueia ataque físico de longe; Safety Wall, golpes de perto.', 'Magia passa pelos dois. Ou puxe ela para fora.', 1],
				['Lex Divina', 'Cala quem começa a conjurar nela.', 'Conjuração instantânea ou cura de silêncio.', 1]] }],
			[1648, { papel: 'Whitesmith', fases: [70, 40, 30, 10], resumo: 'Tira o seu equipamento antes de bater. O perigo é continuar a luta sem ele.', golpes: [
				['Full Strip', 'Derruba arma, escudo, armadura e elmo.', 'Full Chemical Protection evita. Sem isso, reequipe assim que puder.', 2],
				['Quebra de armadura', 'Pode quebrar armadura, elmo e escudo.', 'Equipamento que não quebra, ou alguém para consertar.', 1],
				['Mammonite', 'Golpe pesado, que perde a recarga abaixo de 30%.', 'Acelere no fim.', 2]] }],
			[1650, { papel: 'Sniper', fases: [70, 40, 30, 10], resumo: 'Acerta de até 14 células e enche o chão de armadilhas. Encoste nela.', golpes: [
				['Sharp Shooting', 'Meio segundo de conjuração e um tiro em linha, que repete com frequência.', 'Lute colado, com o HP cheio.', 2],
				['Armadilhas', 'Claymore, Sandman e Shockwave em volta: ferem, põem para dormir e tiram SP.', 'Leve a luta para onde ela ainda não pisou.', 1],
				['Troca de elemento', 'Vira Water aos 70%, Holy aos 40% e Ghost aos 10%.', 'Tenha um segundo elemento de ataque à mão.', 1]] }],
			[2237, { papel: 'Professor', fases: [30], resumo: 'É Ghost 3: golpe neutro fere pouco, use elemento. Tira bênçãos, prende e solta magia dos quatro elementos.', golpes: [
				['Dispell', 'A cada 30 segundos, tira as bênçãos do alvo.', 'Refaça só as que seguram você vivo.', 1],
				['Spider Web e bolts', 'Prende no lugar e solta magia de fogo, gelo, raio e terra. Abaixo de 30%, os bolts de fogo e gelo saem sem conjuração.', 'Guarde o dano alto para os últimos 30%.', 2],
				['Safety Wall e Land Protector', 'Bloqueia golpes de perto e apaga magias do chão.', 'Ataque de longe ou magia direta no alvo.', 1]] }],
			[2239, { papel: 'Stalker', fases: [30], resumo: 'Tira o seu equipamento a cada 5 segundos. O perigo é continuar a luta sem ele.', golpes: [
				['Strip Armor e Strip Shield', 'Tenta os dois a cada 5 segundos. Às vezes usa Full Strip, que pega também arma e elmo.', 'Full Chemical Protection evita. Sem isso, reequipe assim que puder.', 2],
				['Back Stab e Raid', 'Dois golpes fortes de perto, a cada 10 segundos.', 'Mantenha o HP cheio.', 1],
				['Reject Sword', 'Com espada ou adaga, parte do seu golpe pode voltar para você.', 'Outra arma, magia ou ataque de longe.', 1]] }],
			[2240, { papel: 'Clown', fases: [30], resumo: 'Tira uma carta de Tarot a cada 5 segundos, e abaixo de 30% até mais. É sorte: pode não dar em nada ou quase matar.', golpes: [
				['Tarot Card', 'Sorteia o efeito: pode tirar bênçãos, SP ou metade do HP, ou deixar em coma.', 'Alguém pronto para curar, e termine rápido.', 2],
				['Arrow Vulcan', 'Meio segundo de conjuração e vários acertos num alvo, a cada 10 segundos.', 'Quem segura fica com o HP cheio.', 2],
				['Frost Nova e Slow Cast', 'Congela quem está perto e deixa a conjuração do grupo mais lenta.', 'Imunidade a congelamento.', 1]] }],
			[2241, { papel: 'Gypsy', fases: [30], resumo: 'Atordoa todos em volta e aproveita. As cartas de Tarot vêm a cada 10 segundos.', golpes: [
				['Wide Stun', 'Metade das vezes, a cada 10 segundos, atordoa todos em volta.', 'Imunidade a atordoamento é o que mais ajuda.', 2],
				['Tarot Card', 'Sorteia o efeito: pode tirar bênçãos, SP ou metade do HP, ou deixar em coma.', 'Alguém pronto para curar.', 2],
				['Arrow Vulcan', 'Meio segundo de conjuração e vários acertos num alvo, a cada 10 segundos.', 'Quem segura fica com o HP cheio.', 2],
				['Pulse Strike', 'Empurra quem está perto a cada 5 segundos.', 'Volte logo, ou bata de longe.', 1]] }]
		]),
		premios: [
			['Com Wolfchev: um sorteio pelos 13', [[2582, '1 em 12'], [18570, '1 em 12'], [1490, '1 em 12'], [16017, '1 em 12'], [1291, '1 em 12'], [1584, '1 em 12'], [6469, '10 ou 20, 1 em 6'], [6470, '10 ou 20, 1 em 6'], [6471, '10 ou 20, 1 em 6']]]
		],
		troca: ['Para que servem as três lembranças', 'Weird old man (lighthalzen 342,291) troca por equipamento: o Guillotine Katar pede 50 Warrior\'s Will, 100 Blood Thirst e 85 Chills Of Death. Pudding (lhz_cube 233,24) encanta essas peças por 10, com risco de destruir.', [6469, 6470, 6471]]
	},
	12: {   // npc/re/instances/OldGlastHeim.txt e OldGlastHeim_merchants.txt
		frase: 'Volte ao último dia do castelo e enfrente o que Himelmez fez dele.',
		art: 'gl_himel1.bmp',
		historia: [
			'Glast Heim nem sempre foi uma ruína. Diante do castelo, o estudioso Hugin aprendeu a abrir uma fenda para o dia em que tudo acabou.',
			'Naquele dia, Himelmez, a Valquíria dos mortos, invade o castelo atrás de um pedaço do coração de Ymir e transforma os moradores em monstros. O mago Varmundt tenta avisar o comandante Heinrich, que não acredita nele.',
			'Você entra ao lado dos dois: procura sobreviventes, persegue Himelmez até o segundo andar e luta contra a criatura que ela fez com o último soldado de Heinrich.'
		],
		antes: [['ok', 'Só o líder conversa com os NPCs lá dentro', '']],
		mapas: [['1@gl_k', '1º andar', 300], ['2@gl_k', '2º andar', 300]],
		etapas: [
			{ t: 'Abra a fenda com Hugin', m: 0, p: [[150, 20, 'Você chega aqui', 'go']],
				d: 'O líder escolhe "Generate Time Gap". Depois, cada um fala de novo com ele e escolhe "Enter Old Glast Heim".',
				dica: 'São duas conversas: uma cria, a outra entra.' },
			{ t: 'Fale com Varmundt', m: 0, p: [[149, 41, 'Varmundt', 'npc']],
				d: 'Ele está logo na entrada. Só o líder consegue conversar.',
				dica: 'Da segunda vez em diante, escolha "Omit moderately": as três alas somem e você vai direto ao primeiro chefe.' },
			{ t: 'Avise Heinrich', m: 0, p: [[149, 100, 'Heinrich', 'npc']],
				d: 'Suba o corredor central até ele e espere a conversa com Himelmez terminar.',
				dica: 'Na versão completa são uns 2 minutos e meio parados. Não é travamento.' },
			{ t: 'Ala oeste: ache Domun', m: 0, p: [[96, 80, 'Portal', 'go'], [17, 51, 'Domun', 'npc']],
				d: 'Entre pelo portal da esquerda e mate 36 dos 51 monstros. Os que sobram caem sozinhos e o menino Domun aparece no fundo.',
				dica: 'Nada anda enquanto o líder não falar com ele.' },
			{ t: 'Ala leste: ache Holgren', m: 0, p: [[202, 79, 'Portal', 'go'], [291, 145, 'Holgren', 'npc']],
				d: 'O portal da direita se abre. Mate 57 dos 69 e fale com Holgren, no alto da ala.',
				dica: 'Passar perto dos corpos no chão solta de 3 a 7 vermes.' },
			{ t: 'Limpe o norte do castelo', m: 0, p: [[227, 216, 'Portal', 'go'], [150, 240, 'Guardas', 'mob']],
				d: 'Pelo portal ao norte da ala leste, mate 86 dos 100 guardas e arqueiros.',
				dica: 'Os arqueiros acertam de longe: comece por eles.' },
			{ t: 'Chefe: Corrupted Soul', m: 0, boss: true, p: [[147, 257, 'Corrupted Soul', 'boss', 'r'], [156, 258, 'Prêmio', 'npc', 'l'], [150, 284, 'Escada', 'go']],
				d: 'Chegue perto de Himelmez, no salão do norte, e espere ela sair. A Raiz nasce no lugar dela.',
				dica: 'Depois da luta, fale com Varmundt para pegar o prêmio. Sem isso, a escada não deixa você subir.' },
			{ t: 'Os dois Commanders', m: 1, boss: true, p: [[150, 66, 'Centro', 'npc', 'd'], [145, 123, 'Portal oeste', 'go', 'u'], [154, 101, 'Portal leste', 'go', 'd'], [58, 44, '1º', 'boss'], [41, 146, '1º', 'boss'], [211, 45, '2º', 'boss'], [227, 139, '2º', 'boss']],
				d: 'No 2º andar, vá ao centro e espere a conversa. Mate monstros na ala oeste até o 1º Commander aparecer; depois, o mesmo na leste.',
				dica: 'É sorteio: 1 chance em 50 a cada abate, ou 1 em 10 se você pulou a história. Fique rodando a ala, não procure o chefe.' },
			{ t: 'Chefe final: Amdarais', m: 1, boss: true, p: [[150, 180, 'Corredor', 'go'], [158, 255, 'Amdarais', 'boss']],
				d: 'Siga pelo corredor central até o salão do norte. A cada 30 segundos, um fantasma de Varmundt aparece num canto por 10 segundos e dá uma bênção.',
				dica: 'O corredor tem chamas invisíveis e corpos com vermes: não pare no caminho.' },
			{ t: 'Prêmio e sala do tesouro', m: 0, p: [[269, 267, 'Fenda', 'go'], [147, 136, '8 tesouros', 'loot']],
				d: 'Fale com Hugin, que aparece no salão. Antes de sair, volte ao 1º andar e entre na fenda do canto nordeste: ela leva a uma sala com 8 fendas de tesouro.',
				dica: 'Muita gente sai sem ver esta sala. Ela só abre depois de pegar o prêmio com Hugin.' }
		],
		chefes: new Map([
			[2475, { papel: 'Chefe do 1º andar', fases: [50, 30], resumo: 'Não sai do lugar. O perigo é ficar perto sem proteção contra status.', golpes: [
				['Hell\'s Judgement', 'Golpe em toda a volta. Conjura por 5 segundos, e faz isso quando apanha de longe ou é alvo de magia.', 'Viu a barra de conjuração, afaste-se ou termine a luta antes.', 2],
				['Status em área', 'Maldição, silêncio, pedra e atordoamento em todos por perto.', 'Traga imunidade ou cura de status, principalmente para quem cura.', 1],
				['Evil Land', 'Escurece o chão embaixo de alguém e fere quem fica.', 'Saia da mancha.', 1],
				['Abaixo de 50%', 'Cura a si mesma e fica mais forte.', 'Guarde o dano forte para daqui em diante.', 1]] }],
			[2473, { papel: 'Ala oeste, 2º andar', fases: [], resumo: 'Vem por sorteio enquanto você limpa a ala oeste. Corre rápido e bate em sequência.', golpes: [
				['Aparece de repente', 'Nasce em um de 4 pontos da ala, com aviso no topo da tela.', 'Mantenha o grupo junto enquanto limpa.', 1]] }],
			[2474, { papel: 'Ala leste, 2º andar', fases: [], resumo: 'Igual ao primeiro, na ala leste. Quando ela cai, o corredor central abre.', golpes: [
				['Aparece de repente', 'Nasce em um de 4 pontos da ala, com aviso no topo da tela.', 'Mantenha o grupo junto enquanto limpa.', 1]] }],
			[2476, { papel: 'Chefe final', fases: [90, 80, 60, 40, 30, 20], resumo: 'Fraco a Holy e Fire. A luta se decide abaixo de 30% de HP.', golpes: [
				['Fantasma de Varmundt', 'A cada 30 segundos, aparece num dos 4 cantos do salão por 10 segundos.', 'Pise ao lado dele. Abaixo de 20%, o do canto sudeste tira 100% do dano de Amdarais por 30 segundos.', 0],
				['Hell\'s Judgement e Grand Darkness', 'Abaixo de 30%, dois golpes em área que matam quem está fraco.', 'Com menos de 20%, corra para o fantasma do sudeste. Entre 30% e 20%, afaste-se quando ele conjurar.', 2],
				['Undead na armadura', 'Transforma sua armadura em Undead por um tempo.', 'Não use Blessing nem Increase AGI em quem foi atingido: passam a ferir.', 1],
				['Dragon Fear', 'Grito que pode atordoar, calar, confundir ou fazer sangrar quem está perto.', 'Imunidade a atordoamento em quem fica na frente.', 1],
				['Reforços', 'Em quase todas as faixas de HP, 6 monstros entram no salão.', 'Eles somem em 30 segundos: continue no chefe se aguentar.', 1]] }]
		]),
		premios: [
			['Sempre', [[6607, 'Varmundt e Hugin, 1 cada'], [6608, 'Varmundt e Hugin, 1 cada']]],
			['Só na primeira vez', [[6607, '5 com Hugin, no lugar de 1'], [6608, '5 com Hugin, no lugar de 1']]],
			['Chefes', [[4601, 'Amdarais'], [1186, 'Amdarais'], [4603, 'Corrupted Soul'], [2854, 'Corrupted Soul'], [4605, '1st Commander'], [4606, '2nd Commander'], [616, 'os dois chefes']]],
			['Sala do tesouro (1 chance em 4 cada)', [[2022, 'fenda 7'], [15066, 'fenda 3'], [13086, 'fenda 4'], [2949, 'fenda 5'], [21007, 'fenda 8'], [7228, 'fenda 6, sempre']]]
		],
		troca: ['Para que serve o Temporal Crystal', 'O Hugin\'s Butler, ao lado de Hugin (glast_01 210,273), dá as Temporal Boots por 1 cristal e as melhora por mais 5.', [6607, 2499, 22000]]
	},
	14: {   // npc/re/instances/SaraMemory.txt
		frase: 'Uma lembrança de Payon que muda quando você entra nela.',
		historia: [
			'Uma fenda em Dali mostra Payon, só que mais antiga do que devia. Leon, um explorador com os joelhos ruins, pede que você vá ver o que há lá dentro.',
			'Você conhece Sara Irene, filha do chefe da vila. Dois velhos cochicham que ela um dia fará correr sangue nas ruas, e que já mandaram alguém resolver.',
			'Quando a porta da casa se abre, a mãe dela está no chão e o pai, com a espada na mão. O que você faz a seguir é parte da tragédia.'
		],
		antes: [
			['warn', 'Só o líder conversa', 'Todas as falas da história são dele. Quem sai não entra de novo até as 4 h, então se o líder sair, o grupo não avança.'],
			['info', 'Todos os guardas têm de cair', 'Cada parte só abre a próxima com 100% dos inimigos mortos. Muitos Guard Dogs não vêm até você: procure por eles.']
		],
		mapas: [['1@sara', 'A chegada em Payon', 360, 228, 118, 58, 0, 30], ['1@sara', 'A casa de Sara', 360, 60, 184, 162, 0, 30], ['1@sara', 'O caminho do leste', 360, 168, 180, 156, 0, 30], ['1@sara', 'O sul da vila', 360, 58, 0, 214, 0, 30], ['1@sara', 'O centro da vila', 360, 114, 64, 130, 0, 30], ['1@sara', 'O pátio do Doyen', 360, 82, 180, 80, 0, 30], ['1@sara', 'O esconderijo de Sara', 360, 8, 62, 134, 0, 30]],
		etapas: [
			{ t: 'Fale com Leon e ligue o aparelho', m: 0, p: [[250, 155, 'Você chega', 'go', 'd'], [260, 156, 'A Girl', 'npc', 'u'], [240, 145, 'Portal', 'go', 'd']],
				d: 'Cada um fala com Adventurer Leon e aceita. No Dimensional Device, o líder escolhe "Boot up the dimensional device." e todos entram com "Use the dimensional device.". Lá dentro, o líder fala com A Girl.',
				dica: 'A conversa tem umas 30 telas e nenhuma escolha: é só avançar. O portal abre no fim dela.' },
			{ t: 'A casa de Sara', m: 1, p: [[94, 320, 'Você chega', 'go', 'r'], [107, 325, 'Sara Irene', 'npc', 'u'], [112, 311, 'Guardas', 'mob', 'l'], [122, 222, 'Guardas e cães', 'mob', 'r'], [156, 231, 'Guardas', 'mob', 'd'], [188, 220, 'Guardas e cães', 'mob', 'd'], [198, 254, 'Guardas e cães', 'mob', 'u'], [208, 250, 'Portal', 'go', 'd']],
				d: 'O líder fala com Sara e, na única resposta, escolhe "Escape with Sara.". Aparecem 58 guardas e cães, da casa até o portal do leste. Mate todos.',
				dica: 'Os 18 Guard Dogs daqui só atacam se apanharem. Quando o portal não abrir, volte aos grupos do sul e procure um cão parado.' },
			{ t: 'O caminho do leste', m: 2, p: [[230, 311, 'Você chega', 'go', 'r'], [228, 314, 'Cães', 'mob', 'u'], [248, 290, 'Guardas', 'mob', 'l'], [223, 264, 'Guarda', 'mob', 'r'], [228, 248, 'Guardas', 'mob', 'l'], [238, 229, 'Guarda', 'mob', 'l'], [226, 220, 'Guardas', 'mob', 'r'], [220, 203, 'Cães', 'mob', 'r'], [226, 190, 'Portal', 'go', 'd']],
				d: 'São 16 inimigos, em grupos pequenos de norte a sul. O portal fica no fim da descida.',
				dica: 'Não corra direto ao portal: dois guardas ficam sozinhos no caminho (223,264 e 238,229), e o portal depende deles.' },
			{ t: 'O sul da vila', m: 3, p: [[263, 94, 'Você chega', 'go', 'u'], [255, 92, 'Cães', 'mob', 'd'], [228, 64, 'Guardas', 'mob', 'd'], [193, 60, 'Cães', 'mob', 'd'], [166, 67, 'Portal', 'go', 'u'], [120, 39, 'Guardas', 'mob', 'd'], [92, 72, 'Cães', 'mob', 'u'], [84, 58, 'Guardas e cães', 'mob', 'l']],
				d: 'São 45 inimigos. Siga para oeste, passe pelo lugar do portal e continue até a ponta esquerda: mais da metade está lá.',
				dica: 'Depois da ponta oeste, volte ao portal no meio do caminho. Dezesseis cães daqui não atacam primeiro.' },
			{ t: 'O centro da vila', m: 4, p: [[164, 81, 'Você chega', 'go', 'd'], [158, 97, 'Guardas', 'mob', 'l'], [207, 115, 'Guardas', 'mob', 'r'], [222, 148, 'Guardas', 'mob', 'u'], [168, 138, 'Guardas', 'mob', 'u'], [155, 176, 'Guardas', 'mob', 'l'], [155, 180, 'Portal', 'go', 'u']],
				d: 'São 43 guardas em cinco grupos. O maior, com 15, está em cima do portal, no norte.',
				dica: 'Os dois grupos do leste ficam fora do caminho mais curto. Faça a volta por eles antes de subir.' },
			{ t: 'Chefe: Doyen Irene', m: 5, boss: true, p: [[155, 196, 'Você chega', 'go', 'r'], [152, 233, 'Sara Irene', 'npc', 'r'], [155, 224, 'Oito guardas e o Doyen', 'boss', 'd'], [156, 236, 'Doyen', 'npc', 'u'], [88, 188, 'Portal', 'go', 'u']],
				d: 'O líder fala com Sara no fundo do pátio. Vêm 8 guardas; com todos mortos, o Doyen entra. Quando ele cair, o líder fala com ele em 156,236 e o portal do sudoeste abre.',
				dica: 'O minimapa marca o portal para o líder. Ele fica longe do pátio: siga para oeste.' },
			{ t: 'O fim da lembrança', m: 6, p: [[89, 175, 'Você chega', 'go', 'l'], [39, 142, 'Sara Irene', 'npc', 'u'], [16, 143, 'Saída', 'go', 'd']],
				d: 'O líder fala com Sara no oeste e a história termina. Cada um precisa passar pelo portal de saída (16,143) e falar com Leon em Dali: 770 mil de EXP e 1 milhão de job na primeira vez, 550 mil de cada nas outras.',
				dica: 'Não saia de outro jeito: é o portal que marca a sua visita como feita. Sem ele, Leon não paga.' }
		],
		chefes: new Map([
			[2542, { papel: 'O chefe da vila, pai de Sara', fases: [], resumo: 'Luta curta, com 433 mil de HP e uma única skill. Só aparece depois dos 8 guardas do pátio.', golpes: [
				['Millennium Shield', 'Cria de 2 a 4 escudos, e cada um engole um golpe inteiro, por mais forte que seja. Refaz depois de 30 segundos.', 'Quebre com golpes rápidos e só então use o mais forte.', 1],
				['Oito guardas', 'Vêm antes dele, em duas fileiras no pátio.', 'Fique no meio delas e use golpe em área.', 1]] }]
		]),
		premios: []
	},
	16: {   // npc/re/instances/HorrorToyFactory.txt e merchants/HorrorToyFactory_merchants.txt
		frase: 'Entre disfarçado numa fábrica de brinquedos que não quer visita.',
		historia: [
			'Em Lutie havia uma fábrica de brinquedos. Quando ela fechou, o artesão fez uma última boneca, deu a ela o nome de Celine Kimi e chorou. A boneca acordou.',
			'Catherine Jet Johnson, a ajudante dele, encontrou o velho morto e Kimi de pé ao lado. Desmaiou e acordou lá fora, com um crânio no lugar do rosto.',
			'Ela não culpa Kimi e quer saber o que houve naquele dia. Você entra com ela, vestido de operário, enquanto uma voz repete para a boneca que ninguém a ama.'
		],
		antes: [['warn', 'Não entre transformado em monstro', 'Catherine e o portal recusam. Espere o efeito acabar.']],
		mapas: [['1@xm_d', 'Setor 1', 260, 0, 6, 132], ['1@xm_d', 'Setor 2', 260, 120, 6, 132], ['1@xm_d', 'Do setor 2 à sala do Papai Noel', 260, 60, 88, 134], ['1@xm_d', 'Setor 3', 260], ['1@xm_d', 'Sala da Kimi', 260, 154, 132, 106]],
		etapas: [
			{ t: 'Fale com Catherine em Lutie', m: 0, p: [[111, 22, 'Você chega aqui', 'go']],
				d: 'Na primeira vez são duas conversas: na primeira ela conta a história, na segunda o líder escolhe "Unlock Horror Toy Factory". Depois, cada um entra pelo portal ao lado dela.',
				dica: 'Quem não é o líder não precisa ouvir a história, só passar pelo portal.' },
			{ t: 'Vista o uniforme', m: 0, p: [[112, 20, 'Catherine', 'npc', 'u'], [116, 16, 'Uniformes', 'loot', 'r'], [10, 20, 'Uniformes', 'loot'], [13, 105, 'Uniformes', 'loot']],
				d: 'O líder fala com Catherine e escolhe "I know your situation. Let\'s start quickly!". Em uns 20 segundos aparecem as caixas de uniforme.',
				dica: 'O uniforme dura 3 minutos. Sem ele, cada trecho do galpão chama de 4 a 6 guardas.' },
			{ t: 'Setor 1: limpe a linha', m: 0, p: [[65, 68, 'Biscoitos e caixas', 'mob'], [71, 129, 'Coordenador', 'npc', 'd'], [65, 127, 'Presente', 'loot', 'r'], [76, 129, 'Portal', 'go']],
				d: 'Mate 38 dos 67 e o resto cai sozinho. O líder, de uniforme, fala com o Coordenador; então cada um, também de uniforme, pega um presente na caixa ao lado e passa pelo portal.',
				dica: 'O portal só aceita quem carrega o presente. Renove o uniforme na caixa da entrada antes de subir. Se o líder falar sem ele, vêm 11 guardas e o Coordenador só volta em 1 minuto.' },
			{ t: 'Setor 2: os dez operários', m: 1, p: [[183, 100, 'Catherine e uniformes', 'npc'], [155, 98, '1', 'npc'], [130, 72, '2', 'npc'], [134, 34, '3', 'npc'], [195, 28, '4', 'npc'], [228, 30, '5', 'npc'], [203, 55, '6', 'npc'], [132, 52, '7', 'npc'], [162, 52, '8', 'npc'], [242, 17, '9', 'npc', 'r'], [209, 15, '10', 'npc']],
				d: 'Siga o corredor até o portal do fim. O líder fala com Catherine e escolhe "I know what to do". Depois, falem com os 10 operários: de uniforme, escolha "Do you know about the doll maker?".',
				dica: 'Grupo forte pode ir sem uniforme: o operário conta do mesmo jeito e é mais rápido, mas chama 21 guardas. Dá para dividir os operários entre vocês.' },
			{ t: 'Volte e suba até o Papai Noel', m: 2, p: [[184, 109, 'Portal de volta', 'go', 'r'], [130, 178, 'Portal norte', 'go'], [131, 208, 'Papai Noel', 'npc']],
				d: 'Com os 10 contados, volte pelo portal ao lado de Catherine, siga o corredor para oeste e suba até o portal do norte.',
				dica: 'A conversa entre Antonio e o Papai Noel leva 1 minuto. Os portais só abrem quando ela termina.' },
			{ t: 'Setor 3: ache o Antonio', m: 3, p: [[107, 208, 'Portal', 'go', 'd'], [60, 196, '7 em 10', 'mob', 'r'], [200, 231, '3 em 10', 'mob', 'u']],
				d: 'Passe pelo portal da esquerda e procure o Antonio. Ele está na ala oeste 7 vezes em 10; senão, na ala nordeste, aonde se chega andando pelo norte da ala oeste.',
				dica: 'Ele tem 44 de HP e perde 1 por acerto: use golpe rápido ou de muitos acertos, não o mais forte. Ele foge e se teleporta. Quando cai, todo o resto cai junto.' },
			{ t: 'Chefe: Celine Kimi e o fantasma', m: 4, boss: true, p: [[167, 208, 'Você chega', 'go'], [222, 183, 'Catherine', 'npc', 'r'], [231, 184, 'Kimi', 'boss', 'd'], [226, 190, 'Fantasma', 'boss', 'u']],
				d: 'O portal da direita da sala do Papai Noel abre. Chegue perto de Catherine e espere 1 minuto de conversa: as duas nascem juntas, com 20 milhões de HP cada.',
				dica: 'Bata nas duas por igual ou derrube uma de uma vez: a cada 10 segundos, a mais ferida se cura pela outra.' },
			{ t: 'Os dez presentes', m: 4, p: [[205, 159, 'Saída sul', 'go', 'r'], [218, 138, '10 presentes', 'loot', 'r'], [218, 150, 'Portal para Lutie', 'go']],
				d: 'Desça pela saída do sul e abra os 10 presentes: cada um deixa de 2 a 8 Bloody Coins no chão e sorteia mais 3 itens.',
				dica: 'O portal de volta só aparece depois da fala de Catherine, uns 30 segundos. Dá tempo de juntar tudo.' }
		],
		chefes: new Map([
			[2996, { papel: 'A boneca', fases: [20, 10, 5], resumo: 'Começa a luta com 30% do HP. Lute dentro da sala: se ela sair, as duas somem e a luta recomeça do zero.', golpes: [
				['Elo com o fantasma', 'A cada 10 segundos, as duas vão para o HP da mais inteira, e ainda ganham metade da diferença.', 'Bata nas duas por igual. Com uma derrotada, a outra não cura mais.', 1],
				['Linhas de fogo', 'Solta quatro linhas de fogo a partir dela, ou 21 focos espalhados em volta.', 'Saia do fogo: ele fere por até 6 segundos. Resistência a Fire ajuda.', 1],
				['Max Pain', 'Abaixo de 10%, devolve 90% do dano que recebe, por 10 segundos.', 'Pare de bater enquanto o efeito durar, ou termine a luta antes de ela conjurar.', 2],
				['Sono e pedra', 'Abaixo de 20%, põe para dormir e petrifica todos em 14 células.', 'Imunidade ou cura de status para quem fica perto.', 1],
				['Wide Soul Drain', 'Abaixo de 10%, tira todo o SP de quem está perto.', 'Guarde poção de SP.', 1]] }],
			[2997, { papel: 'A voz', fases: [20, 10, 5], resumo: 'O fantasma que atormenta Kimi. Tem o mesmo HP e golpes iguais, mais fracos.', golpes: [
				['Elo com a Kimi', 'Cura e é curado por ela, como na ficha da Kimi.', 'É o melhor para cair primeiro: some a cura e sobra só a boneca.', 1],
				['Max Pain', 'Abaixo de 10%, devolve 30% do dano por 10 segundos.', 'Mesmo assim pode matar quem bate muito forte: pare enquanto durar.', 2]] }]
		]),
		premios: [
			['Nos dez presentes', [[7642, 'de 31 a 71 no total'], [644, 'presentes 1, 5 e 9'], [617, 'presentes 1, 4, 7 e 10'], [603, 'presentes 2, 6 e 10'], [616, 'presentes 2, 5 e 8'], [12246, 'presentes 3, 6 e 9'], [22534, 'presentes 1, 4, 7 e 10, raro'], [7228, 'presentes 4 e 8'], [7229, 'presentes 3 e 7']]],
			['Equipamento, 1 chance em 20 cada', [[13442, 'presente 2'], [2486, 'presente 3'], [2976, 'presente 5'], [2977, 'presente 6'], [2978, 'presente 8'], [18848, 'presente 9']]]
		],
		troca: ['Para que serve a Bloody Coin', 'Em Lutie, ao lado da entrada (xmas 240,291 a 297): Billy vende a Lush Rose por 500, Cain faz as Evilspirit Gloves por 1.000 mais os três acessórios, e Black Beard Joe encanta por 15.', [7642, 18848, 2980, 16029]]
	},
	17: {   // npc/re/instances/FacewormsNest.txt
		frase: 'Uma corrida contra o relógio dentro do ninho das cobras gigantes.',
		historia: [
			'Uma fenda em Dali dá numa floresta do passado, onde caravanas inteiras sumiram. O que as atacava eram os Faceworms, cobras gigantes de cara humana.',
			'Lá dentro, Chaos e Iris caçam os mesmos bichos e acham que você veio disputar o prêmio. Cada clareira tem um Faceworm maior, e o rastro termina no poço da rainha.',
			'O que ficou das caravanas ainda está pela floresta. Em Payon, há gente esperando por essas coisas até hoje.'
		],
		antes: [['info', 'O HP cresce com o grupo', 'Cada pessoa a mais dá 2 milhões à rainha e 11 vermes por clareira.']],
		mapas: [['1@face', '1ª clareira', 400], ['1@face', '2ª clareira', 400, 66, 80, 240], ['1@face', '3ª clareira', 400, 110, 100, 266], ['1@face', '4ª clareira', 400, 185, 30, 165], ['1@face', 'O poço da rainha', 400, 174, 120, 76], ['1@face', 'A floresta toda', 400]],
		etapas: [
			{ t: 'Reserve e entre pela fenda', m: 0, p: [[112, 370, 'Você chega aqui', 'go'], [110, 348, 'Chaos', 'npc', 'r']],
				d: 'O líder fala com o Magic Scholar e escolhe "Reserve Faceworm\'s Nest". Cada um entra pelo Interdimensional Device. Lá dentro, o líder fala com Chaos.',
				dica: 'A conversa dura uns 50 segundos e o relógio só começa quando ela acaba. Use esse tempo para as bênçãos.' },
			{ t: '1ª clareira: os ovos', m: 0, boss: true, p: [[70, 332, 'Vermes', 'mob'], [65, 190, 'Desça', 'go'], [145, 74, 'Dark Faceworm', 'boss', 'r'], [155, 82, 'Baú', 'loot'], [149, 92, 'Portal', 'go', 'u']],
				d: 'Siga para oeste, desça e vire a leste. Quando sobrarem 2 vermes, o Dark Faceworm aparece no fim do caminho.',
				dica: 'Abra o baú assim que ele cair: o relógio da etapa só para no baú. Até 2 minutos, o prêmio vem no melhor sorteio.' },
			{ t: '2ª clareira: as bolas d\'água', m: 1, boss: true, p: [[120, 97, 'Chaos', 'npc', 'r'], [118, 192, 'Vermes', 'mob'], [161, 272, 'Dark Faceworm', 'boss', 'u'], [139, 100, 'Portal', 'go']],
				d: 'O líder fala com Chaos e a caça começa em 40 segundos. Suba até o Dark Faceworm e abra o baú. Depois, volte tudo: o portal abriu lá embaixo, perto de onde vocês chegaram.',
				dica: 'As bolas d\'água nascem ao lado dele e atiram por 20 segundos. Leve a luta para longe delas.' },
			{ t: '3ª clareira: o desfiladeiro', m: 2, boss: true, p: [[153, 113, 'Chaos', 'npc', 'u'], [202, 204, 'Venom Bugs', 'mob'], [245, 241, 'Venom Bugs', 'mob'], [278, 308, 'Dark Faceworm', 'boss', 'r'], [248, 185, 'Portal', 'go']],
				d: 'O líder fala com Chaos. No caminho e na clareira há 9 trechos que soltam de 25 a 50 Venom Bugs. Mate os vermes, o Dark Faceworm e volte ao portal no meio do caminho.',
				dica: 'Os Venom Bugs explodem em 5 segundos. Passe correndo: parar no meio deles é o que mata.' },
			{ t: '4ª clareira: a névoa', m: 3, boss: true, p: [[261, 170, 'Você chega', 'go'], [262, 100, 'Vermes', 'mob'], [214, 108, 'Dark Faceworm e baú', 'boss', 'd'], [204, 122, 'Portal', 'go']],
				d: 'Começa sozinha 6 segundos depois que alguém chega. Mate os vermes da parte leste e do sul; o Dark Faceworm aparece a oeste.',
				dica: 'As manchas de veneno do chão não saem até ele cair. Ande por fora delas.' },
			{ t: 'Chefe: Faceworm Queen', m: 4, boss: true, p: [[210, 145, 'Você chega', 'go', 'r'], [213, 153, 'Rainha', 'boss'], [214, 172, 'Norte', 'npc'], [226, 160, 'Leste', 'npc', 'r'], [200, 158, 'Oeste', 'npc', 'u'], [214, 140, 'Sul', 'npc']],
				d: 'Ela sai do poço pouco mais de 1 minuto depois que alguém chega perto. Se Chaos gritar "Lure it to the north" (ou south, east, west), puxe a rainha até ele e encoste nele em 15 segundos.',
				dica: 'O golpe do Chaos tira de 200 mil a 2 milhões, mais com o grupo cheio, mas nunca deixa a rainha abaixo de 5 milhões.' },
			{ t: 'Baú e tesouros da caravana', m: 5, p: [[213, 157, 'Baú final', 'loot', 'u'], [215, 159, 'Saída', 'go'], [183, 314, 'Baú', 'loot'], [80, 213, 'Baú', 'loot'], [31, 364, 'Baú', 'loot'], [307, 56, 'Baú', 'loot'], [310, 263, 'Baú', 'loot'], [70, 36, 'Baú', 'loot']],
				d: 'Abra o baú da rainha na hora: até 4 minutos e meio de luta, ele dá o melhor sorteio. Abrir também espalha pela floresta uns 13 baús dos 27 lugares possíveis.',
				dica: 'Os portais funcionam na volta. Se sobrar tempo, refaça o caminho atrás dos baús antes de sair.' }
		],
		chefes: new Map([
			[2530, { papel: 'Um em cada clareira', fases: [], resumo: 'Aqui ele nasce com menos HP que o da ficha: 2,8 milhões sozinho, 3,4 milhões com quatro. O truque muda a cada clareira.', golpes: [
				['1ª: ovos', 'Põe 2 ou 4 ovos em volta. Os que sobram em 12 segundos viram cura para ele.', 'Quebre os ovos: têm 10 de HP e perdem 1 por acerto.', 1],
				['2ª: bolas d\'água', 'De 2 a 4 bolas atiram Water Ball por 20 segundos.', 'Não dá para destruir: leve a luta para outro canto.', 1],
				['3ª: Venom Bugs', 'Solta um quadrado de insetos que explodem em 5 segundos e recupera HP.', 'Saia de perto assim que aparecerem.', 2],
				['4ª: névoa', 'De 4 a 9 nuvens de veneno em volta, por até 30 segundos.', 'Dê uns passos para fora e puxe ele com você.', 1],
				['Acid Breath e Dragon Fear', 'Envenena de longe; de perto, pode atordoar, calar, confundir ou fazer sangrar.', 'Imunidade a atordoamento ajuda quem fica na frente.', 1]] }],
			[2529, { papel: 'A rainha', fases: [], resumo: 'Nasce com 28 milhões de HP para quem vai sozinho e 34 milhões para quatro. Usa os quatro truques das clareiras, trocando conforme perde HP.', golpes: [
				['Troca de pele', 'A cada 25 segundos pode virar de Wind, Earth, Water ou voltar a Poison.', 'Leia o aviso na tela e troque o elemento do ataque.', 1],
				['Fúria por dano', 'Se perder muito HP em poucos segundos sem morrer, recupera 80% do que perdeu e fica vermelha.', 'Mate de uma vez ou bata com ritmo. O limite é 3,2 milhões sozinho e 4,4 milhões com quatro.', 1],
				['Longe do ninho', 'Fora da área do poço, fica vermelha por 15 segundos.', 'Lute perto do centro. A tela avisa 4 segundos antes.', 2],
				['Earthquake', 'Tremor em volta dela, depois de 5 segundos de conjuração.', 'Viu a barra, afaste-se.', 2],
				['Ovos', 'Quatro ovos inteiros depois de 12 segundos curam 1 milhão por pessoa no mapa.', 'Quebre os ovos antes de voltar nela.', 1]] }],
			[2532, { papel: 'A rainha em fúria', fases: [], resumo: 'A mesma rainha com o triplo do ataque. Vira Fire 1: Water é o que mais fere.', golpes: [
				['Hell\'s Judgement', 'Golpe em 14 células em volta, depois de 3 segundos de conjuração.', 'Afaste-se ou cure antes. É o golpe que mais mata aqui.', 2],
				['Pulse Strike', 'Empurra e fere quem está a até 7 células.', 'Volte a ela depois do empurrão, sem sair da área do poço.', 1],
				['Snap', 'Salta até você quando você foge.', 'Fugir não adianta: use a cura e espere ela voltar ao normal.', 1]] }]
		]),
		premios: [
			['Um em cada baú de clareira, dois no da rainha', [[20717, 'o comum nas clareiras'], [20718, 'com slot: 60% de chance em cada uma da rainha']]],
			['Nos baús da caravana', [[6648, '60% de chance em cada'], [7228, '30% de chance em cada'], [7229, '10% de chance em cada'], [6650, 'para Payon'], [6651, 'para Payon'], [6652, 'para Payon'], [6653, 'para Payon']]]
		],
		troca: ['O que as caravanas deixaram', 'Quatro pessoas em Payon esperam por estes itens: Old Ring (157,54), Old Photo Album (161,54), Old Pill (161,50) e Rusty Bracalet (139,68). Cada uma dá EXP uma vez por dia.', [6650, 6652, 6653, 6651]]
	},
	18: {   // npc/re/instances/GhostPalace.txt e merchants/ghost_palace_exchange.txt
		frase: 'Reviva a noite em que um guarda leal perdeu tudo, menos a espada.',
		historia: [
			'O rei nomeia o guarda Sakray para proteger a princesa Tiara, que vai se casar com o príncipe de um país vizinho. Nenhum dos dois quer esse casamento.',
			'Monstros invadem o palácio, o rei culpa Sakray e o prende. Na cela, uma voz oferece poder sem limite: é Tartanos, a espada mágica.',
			'Você anda pelas lembranças dessa noite, andar por andar, até entender o que Sakray fez com a espada na mão.'
		],
		antes: [['warn', 'Pelo portal, só o líder entra', 'O Interdimensional Device recusa os outros membros. Os monstros são fracos: dá para fazer sozinho.']],
		mapas: [['1@spa', '1º andar', 240, 12, 166, 60], ['1@spa', '2º andar', 240, 90, 90, 60], ['1@spa', '3º andar', 240, 12, 12, 60], ['1@spa', '4º andar', 240, 168, 166, 60], ['1@spa', '5º andar', 240, 168, 12, 60]],
		etapas: [
			{ t: 'Abra a passagem', m: 0, p: [[42, 196, 'Você chega aqui', 'go']],
				d: 'O líder fala com o Unpleasant Royal Guard e escolhe "I will help". Depois, entra pelo Interdimensional Device ao lado dele.',
				dica: 'As falas de dentro são rápidas de passar, mas cada andar só começa depois da conversa.' },
			{ t: '1º andar: a sala do rei', m: 0, p: [[41, 204, 'Rei', 'npc', 'r'], [41, 217, 'Passagem', 'go']],
				d: 'Fale com o Rei e mate as três levas: 4, 2 e 3 guardas amaldiçoados. A passagem abre no norte da sala.',
				dica: 'Quer mais Gray Shard? Espere uns 3 segundos entre os dois últimos da primeira leva: a segunda vem dobrada. Com pressa, mate os dois juntos.' },
			{ t: '2º andar: a princesa', m: 1, p: [[114, 120, 'Você chega', 'go', 'r'], [132, 122, 'Sakray', 'npc', 'd'], [135, 125, 'Tiara', 'npc', 'u'], [117, 137, 'Passagem', 'go']],
				d: 'Fale com o Lurid Royal Guard, ao lado da princesa. São mais três levas: 4, 3 e 3.',
				dica: 'Falar com a princesa não adianta: quem começa é o guarda.' },
			{ t: '3º andar: a prisão', m: 2, p: [[60, 43, 'Você chega', 'go', 'r'], [32, 54, 'Rei', 'npc'], [54, 28, 'Passagem', 'go', 'r']],
				d: 'Fale com o Rei e espere uns 35 segundos pela conversa com a espada. Depois vêm duas levas, de 5 e de 3.',
				dica: 'Quando a passagem abre, 35 monstros enchem a sala. Eles não contam para nada: passe direto, ou mate todos se quiser Gray Shard.' },
			{ t: '4º andar: o príncipe', m: 3, boss: true, p: [[218, 186, 'Você chega', 'go', 'r'], [199, 214, 'Sakray', 'npc', 'r'], [198, 218, 'Torturous Redeemer', 'boss'], [178, 186, 'Passagem', 'go', 'd']],
				d: 'Mate as duas levas, de 5 e de 2, e fale com o Lurid Royal Guard no norte. O Torturous Redeemer nasce ali com um ajudante no sul.',
				dica: 'A passagem só abre com os dois mortos. Se ela não aparecer, falta o Sweet Slaughter do sul.' },
			{ t: '5º andar: Sakray', m: 4, boss: true, p: [[186, 57, 'Você chega', 'go'], [216, 43, 'Tiara', 'npc'], [200, 45, 'Redeemer', 'boss', 'u'], [196, 41, 'Sakray', 'npc', 'd']],
				d: 'Fale com a princesa e mate três levas de 4. O Torturous Redeemer volta por 5 segundos e some sozinho; então, fale com Sakray.',
				dica: 'Dá para matar o Redeemer nesses 5 segundos, e ele deixa 2 Gray Shard: guarde um golpe forte.' },
			{ t: 'Troque e saia', m: 4, p: [[204, 29, 'Rei', 'npc', 'r'], [210, 28, 'Saída', 'go', 'l']],
				d: 'Uns 30 segundos depois da conversa, a saída abre no sul. O prêmio vem ao passar por ela.',
				dica: 'O Rei ao lado da saída troca Gray Shard por equipamento. Sair voando ou deslogar perde o prêmio.' }
		],
		chefes: new Map([
			[2959, { papel: '4º andar', fases: [], resumo: 'Só 124 mil de HP: para o seu nível, cai num golpe. É Earth 3, fraco a Fire.', golpes: [
				['Fire Pillar', 'Arma pilares de fogo perto de quem se aproxima.', 'Não pare em cima da marca no chão.', 1],
				['Magnum Break', 'Empurra e fere quem está colado.', 'Nada de especial a fazer.', 1]] }],
			[2961, { papel: '5º andar, só 5 segundos', fases: [], resumo: 'A última lembrança dele. Não ataca de verdade e some em 5 segundos.', golpes: [
				['Desaparece', 'O jogo tira ele da sala 5 segundos depois de aparecer.', 'Mate antes para ficar com o que ele deixa.', 0]] }]
		]),
		premios: [
			['Ao sair', [[6672, '2 na primeira vez, 1 nas outras']]],
			['Pelo caminho', [[6672, 'todos os monstros podem deixar']]]
		],
		troca: ['Para que serve o Gray Shard', 'O Rei, na saída, e o Dimension Traveler (dali02 51,130) dão uma arma Thanos por 200 ou uma peça Gray por 100. O Traveler também tem a Knight Sakray Card, por 10.000.', [6672, 13441, 15090, 27184]]
	},
	19: {   // npc/re/instances/DevilTower.txt
		frase: 'Segure os selos com Thanatos e siga Loki até o porão de Morocc.',
		art: 'tnm_lucile01.bmp',
		historia: [
			'A historiadora Shep e o fada Artie acharam uma fenda para o dia em que o herói Thanatos enfrentou o demônio Morocc no alto da torre.',
			'Você chega quando a tropa já está quase toda ferida. Lucile, da guilda dos assassinos, sobe atrás de Thanatos, e você segura os selos que alimentam o demônio.',
			'O choque dos dois poderes abre outra fenda, para o castelo de Morocc. Lá, Loki precisa parar um cavaleiro que quer acordar o que dorme na parede.'
		],
		antes: [['warn', 'Cada pessoa fala com a Shep, não só o líder', 'Sem a missão dela, o portal não deixa entrar. Vale por 1 h 30.'], ['info', 'O líder não pode estar com mercenário', 'Loki entra no lugar dele na última luta.']],
		mapas: [['1@tnm1', 'O acampamento', 180, 12, 58, 70, 20], ['1@tnm1', 'Os feridos', 180, 12, 92, 52, 20], ['1@tnm1', 'A escada', 180, 85, -18, 80, 20], ['1@tnm1', 'O patamar', 180, 108, 70, 62, 20], ['1@tnm2', 'O topo da torre', 280, 48, 64, 172], ['1@tnm3', 'Castelo de Morocc: o quarto', 200, 2, 138, 62], ['1@tnm3', 'Castelo de Morocc: o corredor', 200, 80, 136, 62], ['1@tnm3', 'Castelo de Morocc: a escada', 200, 154, 148, 46], ['1@tnm3', 'O porão', 200, 42, 0, 112]],
		etapas: [
			{ t: 'Shep, Artie e o portal', m: 0, p: [[50, 104, 'Você chega aqui', 'go']],
				d: 'Todos falam com Historian Shep e escolhem "Volunteer". O líder fala com Magic Scholar Artie e ativa o aparelho. Então cada um entra pelo Dimensional Device.',
				dica: 'Quem sair pode entrar de novo até seguir o Dewey, na 3ª etapa. Depois dele, sair é o fim.' },
			{ t: 'Cure os sete soldados', m: 1, p: [[56, 110, 'Heim', 'npc', 'u'], [47, 109, 'Fama', 'npc', 'd'], [39, 114, '1', 'loot', 'u'], [30, 120, '2', 'loot'], [25, 117, '3', 'loot', 'd'], [19, 118, '4', 'loot', 'u'], [18, 110, '5', 'loot'], [24, 104, '6', 'loot'], [31, 110, '7', 'loot']],
				d: 'Espere uns 25 segundos e o líder fala com Officer Heim. Peça um kit para a Healer Fama e use num soldado: são 10 segundos parado em cada um.',
				dica: 'Ela dá só 1 kit por vez, mas para cada pessoa. Em quatro, cada um cuida de um lado e acaba em duas viagens.' },
			{ t: 'Lucile e os assassinos', m: 0, p: [[46, 105, 'Lucile', 'npc', 'r'], [70, 108, 'Dewey', 'npc', 'u']],
				d: 'O líder fala com Lucile e espera uns 45 segundos de conversa. Dewey aparece à direita: cada um fala com ele e escolhe "Move now".',
				dica: 'Daqui não se volta. Confira bênçãos e poções antes de falar com Dewey.' },
			{ t: 'A escada das sombras', m: 2, p: [[91, 23, 'Você chega', 'go'], [122, 23, 'Evil Shadows', 'mob', 'd'], [158, 24, 'Louie', 'npc']],
				d: 'Em 40 segundos descem 27 sombras, 9 de cada tipo. Cada pessoa precisa de 7 de cada tipo para o Louie deixar passar.',
				dica: 'Subam juntos e fiquem perto: com 9 de cada, quem perder 3 de um tipo não completa a conta.' },
			{ t: 'Conserte a Lucile', m: 3, p: [[124, 86, 'Você chega', 'go', 'd'], [138, 96, 'Lucile', 'npc'], [135, 99, 'Huey', 'npc', 'r']],
				d: 'O líder fala com Lucile, perde 30% do HP e fica 40 segundos parado. Nesse tempo vêm 16 sombras. Depois, cada um fala com Huey para subir.',
				dica: 'Levar dano ou andar interrompe o conserto. Se acontecer, mate as 16 sombras primeiro e fale com ela de novo: não custa mais HP.' },
			{ t: 'Os cinco selos', m: 4, boss: true, p: [[144, 137, 'Lucile', 'npc'], [68, 167, 'Selo', 'boss'], [90, 86, 'Selo', 'boss', 'd'], [191, 86, 'Selo', 'boss', 'd'], [197, 162, 'Selo', 'boss'], [142, 214, 'Selo', 'boss']],
				d: 'O líder fala com Lucile. Uns 10 segundos depois, nasce um selo na ponta de cada braço, com 3 milhões de HP e 4 sombras. A cada 30 segundos, eles andam para o centro.',
				dica: 'Divida o grupo: um por braço. Faltou algum depois de 3 minutos? Eles voltam às pontas, mas o que já caiu continua contado.' },
			{ t: 'Morocc: a menina', m: 5, p: [[21, 171, 'Você chega', 'go', 'r'], [36, 174, '12 sombras', 'mob', 'd'], [43, 175, 'Menina', 'npc', 'u'], [52, 176, 'Passagem', 'go', 'd']],
				d: 'Fale com Lucile e escolha "Follow". No castelo, mate as 12 sombras e o líder fala com a menina: a passagem abre atrás da estante.',
				dica: 'As sombras chegam uma por segundo, em 9 segundos. Espere todas antes de falar.' },
			{ t: 'O corredor', m: 6, p: [[85, 178, 'Você chega', 'go'], [106, 171, '18 sombras', 'mob'], [134, 156, 'Passagem', 'go', 'r']],
				d: 'São 18 sombras em quatro levas. Com todas mortas, a passagem abre no fim do corredor.',
				dica: 'As últimas nascem lá no fundo: se a passagem não abrir, procure as que ficaram para trás.' },
			{ t: 'A escada do porão', m: 7, p: [[169, 165, 'Você chega', 'go', 'd'], [179, 172, 'Evil Shadow', 'mob', 'r'], [183, 177, 'Passagem', 'go', 'u']],
				d: 'Chegue perto da sombra parada e espere ela falar. Mate as 5 e desça.',
				dica: 'Na sala de baixo há 33 sombras. Elas não contam: vá direto até Loki, no centro.' },
			{ t: 'Chefe: o adorador do demônio', m: 8, boss: true, p: [[97, 6, 'Você chega', 'go'], [97, 48, 'Loki', 'npc'], [93, 52, 'Chefe', 'boss', 'r'], [137, 65, 'Loki', 'npc', 'u']],
				d: 'Fale com Loki, no centro, e espere 1 minuto de conversa. O jogo leva todos para o canto leste; ali, o líder fala com Loki de novo e ele entra na luta como mercenário seu.',
				dica: 'Antes de falar pela segunda vez, abra a janela do mercenário (Ctrl+R) e saiba onde fica o botão das skills. É de lá que sai o Mind Blaster.' },
			{ t: 'Baú, Loki e Shep', m: 8, p: [[69, 70, 'Baú', 'loot', 'd'], [69, 72, 'Loki', 'npc', 'u']],
				d: 'O grupo vai para o lado do baú. Abra, e então cada um fala com Loki duas vezes: a primeira vale a missão, a segunda leva embora.',
				dica: 'Fale com a Shep ao voltar: ela dá a EXP de cada um, e é aí que começa a espera do dia. Quem parou no meio também ganha uma parte.' }
		],
		chefes: new Map([
			[2942, { papel: 'O cavaleiro possuído', fases: [90, 80, 70, 60, 50, 40, 30, 20, 10], resumo: 'Começa invencível: cada acerto tira só 1. Quem quebra a proteção é o Mind Blaster do Loki.', golpes: [
				['Bênção do demônio', 'Fica invencível, bate o dobro e corre mais. Refaz a proteção em até 20 segundos, e cada vez mais cedo a cada 10% de HP perdido.', 'O líder usa o Mind Blaster do Loki nele e todos batem na mesma hora, com o golpe mais forte. O Mind Blaster só volta em 30 segundos.', 2],
				['Minas de gelo', 'Em cruz logo no começo e em X aos 50 segundos do ciclo, até 10 células dele.', 'Fique nos vãos entre os braços do desenho.', 1],
				['Cruzes de fogo', 'Em X aos 20 segundos e em espiral aos 80, empurrando quem pisa.', 'Duram poucos segundos: espere parado num vão.', 1],
				['Pulse Strike', 'Três ondas de Dark em volta, uma por segundo.', 'Recue 6 células ou use proteção contra Dark.', 2],
				['Dark Piercing', 'Golpe em linha reta, uma vez por minuto.', 'Não fiquem todos na mesma direção.', 1]] }]
		]),
		premios: [
			['Baú, sempre', [[7293, 'no chão, em volta do baú'], [749, 'no chão, em volta do baú'], [7511, 'no chão, em volta do baú']]],
			['Baú, sorteio', [[616, '75% de chance'], [748, '50% de chance']]],
			['Uma destas, com refino de +1 a +6 e 3 encantamentos', [[21010, '1 em 6'], [1671, '1 em 6'], [13094, '1 em 6'], [16027, '1 em 6'], [18120, '1 em 6'], [28001, '1 em 6']]]
		]
	},
	20: {   // DIRIGIVEL, versão difícil
		...DIRIGIVEL,
		frase: 'Defenda um dirigível dos Gremlins, e depois do próprio capitão.',
		etapas: dirigivel('Hard', '3 milhões'),
		chefes: new Map([
			[3181, { papel: 'O capitão fora de si', fases: [], resumo: 'Tem o dobro do HP da versão normal e só usa o ataque comum. O resto da dungeon é igual nas duas versões.', golpes: [
				['Rifle', 'Atira de até 10 células.', 'Afastar-se não ajuda. Encoste nele e bata.', 1],
				['Espera você', 'Não ataca enquanto não apanha.', 'Prepare as bênçãos e a cura antes do primeiro golpe.', 0]] }]
		])
	},
	21: {   // npc/re/instances/SarahAndFenrir.txt
		frase: 'Fenrir luta contra uma Valkyrie. Você veio buscar pedaços de gigante.',
		historia: [
			'O Professor Bernhard, pesquisador de armas de Schwarzwald, quer fragmentos dos Gigantes que lutaram em Glast Heim há muito tempo. O aparelho dele leva você àquele dia.',
			'Fenrith Fenrir está lá atrás da espada de Baldur, a Sentinel Breeze. Sarah Irene, uma das doze Valkyries de Valhalla, quer a mesma espada e trouxe os Gigantes com ela.',
			'Ajudar Fenrir ou só caçar os Gigantes é escolha sua. A história anda com ou sem você.'
		],
		antes: [
			['warn', 'A semana só conta depois de falar com Bernhard', 'Ao sair, volte a ele. Antes disso a espera nem começa, e o aparelho não deixa você entrar.'],
			['info', 'Só quer os fragmentos?', 'Dá para ignorar Fenrir depois da conversa no pátio do sul. Uns 11 minutos depois dela, o portal de fuga abre sozinho.'],
			['warn', 'O líder precisa ficar vivo até o fim', 'Quatro passagens só abrem para ele e levam o grupo todo junto. Quem volta à cidade não entra de novo.']
		],
		mapas: [['1@glast', 'A entrada', 400, 326, 264, 58], ['1@glast', 'Glast Heim', 400], ['1@glast', 'A sala da espada', 400, 22, 336, 42], ['1@glast', 'O salão da Sarah', 400, 178, 317, 44], ['1@glast', 'A escadaria do castelo', 400, 164, 257, 70]],
		etapas: [
			{ t: 'Fenrir na entrada', m: 0, p: [[367, 304, 'Você chega', 'go', 'u'], [359, 294, 'Fenrir', 'npc', 'r'], [352, 279, 'Portal', 'go']],
				d: 'O líder fala com Bernhard e escolhe "Yes". Cada um entra pelo aparelho ao lado, com "Enter the time device". Lá dentro, chegue perto de Fenrir: 9 Mutant Galions aparecem e ele mata os que sobrarem em 12 segundos.',
				dica: 'Fique perto dele. Depois da magia, ele fala por 16 segundos, para e recomeça por mais 19. Só aí o portal abre.' },
			{ t: 'Fenrir no pátio do sul', m: 1, p: [[347, 265, 'Você sai aqui', 'go', 'r'], [216, 48, 'Fenrir', 'npc', 'd'], [47, 270, 'Ponto de encontro', 'npc', 'l']],
				d: 'Atravesse o mapa até o pátio do sul. A conversa leva uns 26 segundos e acorda os seis Ancient Gigantes. Dali, o líder tem 5 minutos para encontrar Fenrir no extremo oeste.',
				dica: 'Tire todos da sala da entrada antes dessa conversa: o portal dela se fecha. A caminhada até o oeste leva cerca de 1 minuto em velocidade normal.' },
			{ t: 'Os seis Ancient Gigantes', m: 1, p: [[290, 147, '1', 'boss'], [300, 248, '2', 'boss'], [292, 344, '3', 'boss'], [107, 147, '4', 'boss'], [98, 248, '5', 'boss'], [107, 344, '6', 'boss']],
				d: 'São a razão da viagem: cada um deixa um Fragments Of Gigan no chão. Chegue a poucas células e ele acorda com dois Ancient Medium Gigantes. Podem ser caçados até a hora de sair.',
				dica: 'Antes de Sarah, o melhor é deixar os seis prontos. Quando o líder usa uma passagem, o mapa inteiro vai com ele, até quem está no meio de uma luta.' },
			{ t: 'Os dois Gigantes da Sarah', m: 2, boss: true, p: [[41, 348, 'Você chega', 'go', 'd'], [44, 357, 'Fenrir', 'npc', 'r'], [49, 363, 'Só magia fere', 'boss', 'u'], [41, 363, 'Só físico fere', 'boss', 'd']],
				d: 'O líder encosta em Fenrir, em 47,270, e todos vão para a sala da espada. Depois de 35 segundos de conversa, nascem dois Gigantes: o do leste perde 1 por golpe físico, o do oeste perde 1 por magia.',
				dica: 'Não tem o tipo de dano que falta? Aguente: Fenrir mata os que sobrarem 5 minutos e 20 segundos depois do início. Os outros monstros que surgem ele mata em 6 segundos.' },
			{ t: 'A caminho do castelo', m: 1, p: [[105, 369, 'Você cai aqui', 'go', 'u'], [133, 365, 'Fenrir', 'npc', 'l'], [107, 344, 'Gigantes 6', 'boss', 'r'], [199, 237, 'Portal do castelo', 'go', 'd']],
				d: 'Vinte segundos depois da luta, vocês vão para o noroeste do mapa. Chegue perto de Fenrir e ouça uns 20 segundos. Ao fim da conversa, o líder tem 5 minutos para usar o portal do castelo.',
				dica: 'Não há como desviar de Fenrir, então o relógio começa logo. O Ancient Gigantes 6 fica perto do caminho e dá tempo de passar por ele.' },
			{ t: 'A escadaria', m: 4, p: [[197, 263, 'Vocês chegam', 'go', 'l'], [199, 294, 'Portal', 'go', 'l']],
				d: 'Ouça Fenrir por 7 segundos e suba. O líder passa pelo portal do alto e leva todos para o salão da Sarah.',
				dica: 'Se o líder perder os 5 minutos, o portal do castelo se fecha e a luta acontece sem vocês. Meio minuto depois, o portal de fuga abre.' },
			{ t: 'Chefe: Sarah Irene', m: 3, boss: true, p: [[188, 334, 'Você chega', 'go', 'd'], [200, 336, 'Sarah', 'boss', 'u'], [197, 330, 'Fenrir', 'npc', 'd'], [190, 341, 'Só magia fere', 'mob', 'u'], [214, 331, 'Só físico fere', 'mob', 'd']],
				d: 'Depois de 43 segundos de conversa, aguente 4 minutos e 13 segundos. Fenrir tira o HP dela sozinho e, no fim, avisa na tela que ela está por um fio, com 100 de HP. Aí é com você: cada acerto tira 1.',
				dica: 'Você tem 1 minuto para acertar os 100 golpes. Se não der, Fenrir a mata, a história segue, e ela não deixa nenhum item.' },
			{ t: 'A fuga', m: 1, p: [[200, 224, 'Fenrir', 'npc', 'r'], [351, 269, 'Portal de fuga', 'go', 'd']],
				d: 'Pegue os itens da Sarah: em 40 segundos todos são levados para fora do castelo. Ouça Fenrir por uns 23 segundos e leve o líder até o portal, no leste do mapa. Quando ele passa, o grupo todo vai junto.',
				dica: 'Você tem 5 minutos. Depois disso, 14 pontos do caminho matam na hora quem passar. Os Large Gigantes que surgem não precisam morrer.' },
			{ t: 'O presente e a saída', m: 0, p: [[349, 282, 'Você chega', 'go', 'r'], [359, 294, 'Fenrir', 'npc', 'r'], [376, 303, 'Portal para Dali', 'go', 'u']],
				d: 'Cada pessoa fala com Fenrir para receber o presente e sai pelo portal do canto. Em Dali, cada uma fala com Bernhard: na primeira vez ele deixa escolher um dos brincos de Sarah.',
				dica: 'Só depois da conversa com Bernhard é que os 7 dias começam e o assistente dele aceita os fragmentos.' }
		],
		chefes: new Map([
			[3196, { papel: 'O que você veio buscar', fases: [], resumo: 'São seis, sempre nos mesmos lugares. Não têm truque: aceitam qualquer tipo de dano e batem forte de perto.', golpes: [
				['Acorda de perto', 'É uma estátua até alguém chegar a 4 ou 6 células. Aí nasce com dois Ancient Medium Gigantes.', 'Chegue com HP cheio e deixe quem aguenta ir na frente.', 1],
				['Pancada', 'Tem o ataque comum mais pesado da dungeon, a até 2 células.', 'Lute de longe se puder.', 2],
				['Estátuas no corredor', 'Quando ele acorda, os Stone Gargoyles em volta passam a virar monstros.', 'Eles atiram de longe na saída. Passe direto ou mate de um em um.', 1]] }],
			[3193, { papel: 'A escolta', fases: [], resumo: 'Dois acompanham cada Ancient Gigantes. Aceitam qualquer tipo de dano e não deixam fragmento.', golpes: [
				['Nascem juntos', 'Aparecem colados no Ancient Gigantes, os três ao mesmo tempo.', 'Um golpe em área pega o trio.', 0],
				['Pancada', 'Ataque comum forte, a até 2 células.', 'Derrube os dois primeiro: têm um décimo do HP do grande.', 1]] }],
			[3192, { papel: 'A guarda da sala da espada', fases: [], resumo: 'Vem em par, e os dois têm o mesmo nome. O do oeste, este da ficha, só sente golpe físico. O do leste tem 6,6 milhões de HP e só sente magia.', golpes: [
				['Imunidade trocada', 'O tipo errado de dano tira só 1 por acerto.', 'Veja o número do primeiro golpe. Se saiu 1, troque de alvo.', 1],
				['Reforços', 'A cada 15 segundos, Sarah chama 4 ou 12 monstros em volta.', 'Ignore: Fenrir mata todos 6 segundos depois.', 1],
				['Fenrir termina', 'Depois de 5 minutos e 20 segundos, ele mata os Gigantes que sobrarem.', 'Se você só tem um tipo de dano, basta ficar vivo.', 0]] }],
			[3195, { papel: 'Os Gigantes do salão', fases: [], resumo: 'Entram em pares na luta da Sarah e na fuga. Este só sente golpe físico; o irmão gêmeo, com 2,5 milhões de HP, só sente magia.', golpes: [
				['Cinco levas', 'Entram 2 no começo, 2 com 1 minuto, 2 com 2 minutos, 4 com 3 minutos e 4 pouco antes do golpe final.', 'Mate os que você consegue e puxe os outros para um canto.', 1],
				['Na fuga', 'Mais grupos surgem pelo mapa a partir de 10 segundos depois da conversa com Fenrir.', 'Continue andando. Nenhum deles precisa morrer.', 1]] }],
			[3190, { papel: 'A Valkyrie', fases: [], resumo: 'Os 100 milhões de HP não são para você. Só as magias de Fenrir contam: são 12 golpes, até restar 1 parte em 13, e o último deixa 100 de HP.', golpes: [
				['Imune a tudo', 'Todo acerto tira 1, de qualquer tipo de dano.', 'Não gaste nada nela antes do aviso. Cuide dos Large Gigantes.', 1],
				['A hora certa', 'Aos 4 minutos e 13 segundos, Fenrir avisa na tela e ela fica com 100 de HP.', 'Ataque rápido ou golpe de muitos acertos: são 100 acertos em 1 minuto.', 0],
				['Alcance de 12 células', 'Ela não sai do lugar, mas acerta de longe.', 'Espere num canto do salão, a 13 células ou mais.', 1],
				['O golpe final de Fenrir', 'Aos 5 minutos e 16 segundos ele a mata, e ela some sem deixar nada.', 'Se você quer os itens dela, termine antes.', 1]] }]
		]),
		premios: [
			['De cada Ancient Gigantes, no chão', [[6803, '1 sempre: 6 se matar todos']]],
			['Com Fenrir, no fim', [[607, '1 para cada pessoa'], [608, '1 para cada pessoa']]],
			['Com Bernhard, só na primeira vez', [[28310, 'você escolhe um dos dois'], [28311, 'você escolhe um dos dois']]]
		],
		troca: ['Para que servem os fragmentos', 'O assistente de Bernhard (dali02 93,146) vende outro brinco por 1 e encanta o que você veste por 4. O brinco pode quebrar: 19% na coluna esquerda, 39% na direita, que sorteia bônus maiores. Zerar custa 1.', [6803, 28310, 28311]]
	},
	24: {   // npc/re/instances/NightmarishJitterbug.txt
		frase: 'Vinte salas, uma guilda perdida e uma menina sem memória.',
		historia: [
			'Newoz, o antigo mestre da guilda White Wings, sumiu durante uma aventura. Roel e Runane, os novatos, acharam o último lugar em que ele foi visto e abriram um portal para lá.',
			'É uma fenda onde os mesmos fatos se repetem. As salas parecem não ter fim, e em todas aparecem os Ferres, bichinhos que atacam em bando.',
			'No meio do caminho, o grupo encontra Shaloshi, uma menina que não lembra quem é. Os Ferres eram os únicos amigos dela, e não querem que ela vá embora.'
		],
		antes: [
			['warn', 'Saiu, acabou por hoje', 'A espera começa quando você entra, e Runane não deixa voltar. Se cair, espere alguém reviver você.'],
			['warn', 'Leve os Jitterbug\'s Teeth que já tem', 'Mingmin só troca os dentes na última sala daqui de dentro.'],
			['info', 'Quer mais dentes?', 'Cinco respostas do líder chamam até 6 Jitterbugs a mais. Elas estão nas etapas.']
		],
		mapas: [['1@jtb', 'Sala 1', 400, 6, 8, 46], ['1@jtb', 'Todas as salas', 400], ['1@jtb', 'Salas 15 a 20', 400, 4, 175, 222], ['1@jtb', 'O corredor em volta', 400, 280, 284, 86], ['1@jtb', 'A sala do Ferre', 400, 305, 308, 36], ['1@jtb', 'A última sala', 400, 347, 7, 46]],
		etapas: [
			{ t: 'Fale com Roel e entre', m: 0, p: [[16, 17, 'Você chega aqui', 'go', 'u']],
				d: 'Cada um fala com Roel e escolhe "Yes.". O líder fala com Runane, ao lado, e escolhe "Open the dimensional portal.". Depois, cada um fala com ela e escolhe "Enter Nightmarish Jitterbug.".',
				dica: 'Se você já entrou em outro dia, a primeira conversa com Runane só libera o portal. Fale com ela de novo.' },
			{ t: 'A conversa com Newoz', m: 0, p: [[28, 30, 'Newoz', 'npc', 'r'], [45, 47, 'Portal', 'go', 'r']],
				d: 'O líder fala com Newoz. Daqui em diante, toda sala é igual: mate todos os Ferres, espere 1 segundo e meio, o líder fala com quem aparecer e o portal abre na beirada.',
				dica: '"Hurry." pula a conversa, mas só para o líder que já terminou uma vez e recebeu a recompensa de Roel. Na primeira, a história vem inteira.' },
			{ t: 'Salas 2 a 4', m: 1, p: [[100, 14, 'Entrada da 2', 'go', 'd'], [123, 45, '2: Runane', 'npc', 'u'], [198, 31, '3: Roter', 'npc', 'u'], [292, 22, '4: Shaloshi', 'npc', 'u']],
				d: 'São 10 Ferres na sala 2, 10 na sala 3 e 20 na sala 4. O líder fala com Runane, Roter e a menina, que aqui ainda se chama "???".',
				dica: 'Tem de cair o último Ferre de cada sala. Se ninguém apareceu para conversar, sobrou algum num canto.' },
			{ t: 'Salas 5 a 9', m: 1, boss: true, p: [[20, 108, '5: Newoz', 'npc', 'u'], [111, 115, '6: Roel', 'npc', 'u'], [206, 107, '7: Mingmin', 'npc', 'u'], [285, 114, '8: Newoz', 'npc', 'u'], [375, 117, '9: Newoz', 'npc', 'u'], [368, 104, 'Jitterbug', 'boss', 'd']],
				d: 'São 20, 15, 20, 27 e 15 Ferres. Na sala 9 vem também o primeiro Jitterbug, e ele precisa cair. O líder fala com quem o mapa mostra em cada sala.',
				dica: 'Mais um Jitterbug: na sala 8, o líder escolhe "Talk." e depois "Newoz\'s Red Potion (feat. Muka)". Ele aparece na sala 9 e não trava a passagem.' },
			{ t: 'Salas 10 a 14', m: 1, boss: true, p: [[26, 201, '10: Runane', 'npc', 'u'], [106, 198, '11: Mingmin', 'npc', 'u'], [195, 206, '12: Newoz', 'npc', 'u'], [282, 194, '13: Newoz', 'npc', 'u'], [380, 219, '14: Newoz', 'npc', 'u'], [372, 196, 'Jitterbug', 'boss', 'd']],
				d: 'São 15, 10, 20, 25 e 30 Ferres, com o segundo Jitterbug na sala 14. É o que confunde em vez de calar.',
				dica: 'Mais um Jitterbug: na sala 13, responda "She was talking with someone.". Ele aparece na sala 14.' },
			{ t: 'Salas 15 a 17', m: 2, boss: true, p: [[25, 280, '15: Newoz', 'npc', 'd'], [110, 281, '16: Shaloshi', 'npc', 'd'], [198, 282, '17: Shaloshi', 'npc', 'd'], [210, 273, 'Bando de 9', 'mob', 'd'], [201, 296, 'Jitterbug', 'boss', 'u']],
				d: 'São 35, 30 e 32 Ferres, com outro Jitterbug na sala 17. Lá, 9 Ferres esperam juntos no canto de baixo, à direita.',
				dica: 'Mais um Jitterbug: na sala 16, responda "We\'re happy.". Ele aparece na sala 17.' },
			{ t: 'Salas 18 a 20', m: 2, boss: true, p: [[28, 377, '18: Newoz', 'npc', 'd'], [105, 377, '19: Roel', 'npc', 'd'], [111, 352, 'Portal da 19', 'go', 'd'], [198, 369, '20: Newoz', 'npc', 'd'], [200, 382, 'Jitterbug', 'boss', 'u']],
				d: 'São 32, 19 e 40 Ferres, com o quarto Jitterbug na sala 20. O portal da sala 19 abre na beirada de baixo.',
				dica: 'Mais três: "You just made up those words to look cool!" na 19 chama um na sala 20. "Search alone.", na 20, põe dois junto do chefe. Quem usa "Hurry." repete as respostas da última vez.' },
			{ t: 'O corredor em volta', m: 3, p: [[287, 355, 'Você chega', 'go', 'l'], [287, 296, 'Canto', 'mob', 'l'], [357, 300, 'Canto', 'mob', 'r'], [358, 338, 'Último Ferre', 'mob', 'r'], [311, 358, 'Portal', 'go', 'u']],
				d: 'São 15 Ferres espalhados por todo o corredor. Desça, atravesse por baixo e suba do outro lado. O portal para o centro abre no alto, já perto de onde você chegou.',
				dica: 'Todos os 15 precisam cair. Se o portal não abriu, faça a volta de novo e procure o que ficou para trás.' },
			{ t: 'Chefe: Awakened Ferre', m: 4, boss: true, p: [[335, 320, 'Você chega', 'go', 'd'], [320, 323, 'Newoz', 'npc', 'r'], [322, 335, 'Chefe', 'boss', 'u']],
				d: 'O líder fala com Newoz, e a luta começa no fim da conversa. Vêm o chefe e 12 Ferres. Só o chefe precisa cair.',
				dica: 'O portal fecha quando a luta começa: espere o grupo inteiro na sala antes de falar com Newoz. Esta conversa não tem "Hurry.".' },
			{ t: 'Despedida e última sala', m: 4, p: [[320, 323, 'Newoz', 'npc', 'r'], [325, 325, 'Portal', 'go', 'l']],
				d: 'O líder fala com Newoz mais uma vez. No fim da conversa, um portal largo abre no meio da sala. Todos passam por ele para a última sala.',
				dica: 'Reviva quem caiu antes dessa conversa. O portal não leva quem está morto.' },
			{ t: 'Troque, saia e fale com Roel', m: 5, p: [[360, 23, 'Você chega', 'go', 'd'], [379, 31, 'Newoz', 'npc', 'u'], [375, 28, 'Mingmin', 'loot', 'd'], [391, 30, 'Saída', 'go', 'd']],
				d: 'O líder fala com Newoz para abrir a saída. Troque os dentes com Mingmin e passe pelo portal. Lá fora, cada um fala com Roel e recebe 1.500.000 de EXP de base e 500.000 de classe.',
				dica: 'Mingmin exige uma vaga na mochila e 100 de peso livre. Falar com Roel no fim da primeira vez é o que libera o "Hurry.".' }
		],
		chefes: new Map([
			[3108, { papel: 'O que cala', fases: [], resumo: 'Está nas salas 9 e 17. É o mesmo que vem a mais quando o líder dá as respostas certas. Esses a mais não travam a passagem.', golpes: [
				['Wide Silence', 'Cala todos em 14 células, por até 18 segundos.', 'Imunidade a Silence, ou Green Potion.', 1],
				['Lex Aeterna', 'Marca todos em 8 células: o próximo golpe em você fere em dobro.', 'Depois da marca, não fique na frente dele: Darkness Breath pode vir em seguida.', 1],
				['Darkness Breath', 'Sopro de elemento Dark, a até 6 células.', 'Resistência a Dark. Com a marca, ele fere em dobro.', 2]] }],
			[3109, { papel: 'O que confunde', fases: [], resumo: 'Está nas salas 14 e 20.', golpes: [
				['Wide Confusion', 'Confunde todos em 14 células, por até 18 segundos.', 'Imunidade a Confusion. Sem ela, fique parado e bata de onde está.', 1],
				['Reverberation', 'Deixa uma armadilha de som no chão, ao lado dele.', 'Não lute colado: dê uns passos para trás e puxe ele com você.', 1],
				['Lex Aeterna', 'Marca todos em 8 células: o próximo golpe em você fere em dobro.', 'Espere o próximo golpe com a vida cheia.', 1]] }],
			[3073, { papel: 'O amigo de Shaloshi', fases: [], resumo: 'O Ferre que cuida de Shaloshi, crescido. O perigo maior vem da sala: o frio que cai a cada 30 segundos.', golpes: [
				['Frio na sala', 'A cada 30 segundos, congela por até 15 segundos quem está a menos de 10 células do centro (323,324).', 'Lute encostado na parede de cima, onde ele nasce: ali o frio não chega. Imunidade a Freeze também resolve.', 2],
				['Lex Aeterna', 'Conjura por 2 segundos e marca todos em 14 células: o próximo golpe em você fere em dobro.', 'Espere o golpe seguinte com a vida cheia.', 1],
				['Darkness Breath', 'Sopro de elemento Dark, no nível mais alto, a até 6 células.', 'Resistência a Dark. É o golpe que mais mata quem está marcado ou congelado.', 2],
				['Silence e Confusion', 'Cala e confunde todos em 14 células, cada um por até 18 segundos.', 'Imunidade a Silence e a Confusion. A sala é pequena: não dá para fugir da área.', 1]] }]
		]),
		premios: [
			['Mingmin: 50 Jitterbug\'s Teeth por 1 destes, sorteado', [[616, '1 em 12'], [12246, '1 em 12'], [18122, '1 em 12'], [18123, '1 em 12'], [1935, '1 em 12'], [1990, '1 em 12'], [2988, '1 em 12'], [2989, '1 em 12'], [2990, '1 em 12'], [2991, '1 em 12'], [15100, '1 em 12'], [15101, '1 em 12']]]
		],
		troca: ['Junte os dois pendentes', 'Mingmin, na última sala, junta um Pendant of Harmony e um Pendant of Chaos num Pendant of Maelstrom. Escolha "Strange Pendant" e depois "Combine.". Não falha e não custa mais nada. Tire os dois do corpo antes.', [2990, 2991, 2992]]
	},
	25: {   // npc/re/instances/IsleOfBios.txt e merchants/moro_cav_exchange.txt
		frase: 'Três ilhas no céu, onde os monstros nascem, crescem e voltam da morte.',
		historia: [
			'Um velho sonha sempre com o mesmo pesadelo: Morocc acorda e cobre o mundo de trevas. Ele seguiu o sonho até uma semente amarela, mas é fraco demais para entrar nela.',
			'Lá dentro estão Vrid e Zeith, dois aventureiros de Prontera. A semente os levou para uma ilha que flutua no céu, a Isle of Bios.',
			'O lugar saiu da mente de Ankou, o ceifador. Ali, cada dia é uma vida inteira: os filhotes da primeira ilha viram adultos na segunda e mortos-vivos na terceira.'
		],
		antes: [['warn', 'Saiu, não volta', 'A volta só é aceita nos primeiros 5 minutos depois que você entrou. Morrer e ir para o ponto salvo também tira você: espere alguém reviver.']],
		mapas: [['1@dth1', '1ª ilha: os filhotes', 340, 0, -60, 340, 60, 0], ['1@dth2', '2ª ilha: os adultos', 340, 0, -60, 340, 60, 0], ['1@dth3', '3ª ilha: os mortos-vivos', 148, 42, 41, 56, 4, 0]],
		etapas: [
			{ t: 'Entre pela Yellow Seed', m: 0, p: [[17, 93, 'Você chega aqui', 'go', 'l'], [67, 97, 'Vrid e Zeith', 'npc', 'l']],
				d: 'Na primeira vez, cada um ouve o Wandering Old Man, ao lado da semente. Depois, o líder clica na Yellow Seed e escolhe "Create Memorial dungeon.". Aí cada um clica nela e escolhe "Enter Isle of Bios.".',
				dica: 'A conversa de Vrid e Zeith dura 1 minuto e não prende ninguém: passe por eles e comece a caçar.' },
			{ t: '1ª ilha: 74 filhotes', m: 0, p: [[90, 94, 'Primeiros', 'mob', 'd'], [121, 53, 'Sul', 'mob', 'd'], [124, 164, 'Norte', 'mob', 'u'], [203, 151, 'Centro', 'mob'], [246, 71, 'Sul', 'mob', 'd'], [249, 155, 'Norte', 'mob'], [291, 102, 'Portal', 'go', 'd'], [316, 103, '3 no fim', 'mob', 'u']],
				d: 'Mate todos os 74, espalhados pela ilha inteira. O portal fica no leste (291,102) e só abre quando o último cai.',
				dica: 'Três deles ficam além do portal, na ponta leste. A tela avisa quando faltam 10, 5 e 1. Dá para dividir o grupo entre o norte e o sul.' },
			{ t: '2ª ilha: 74 adultos', m: 1, p: [[17, 93, 'Você chega', 'go', 'l'], [121, 66, 'Sul', 'mob', 'd'], [124, 164, 'Norte', 'mob', 'u'], [203, 151, 'Centro', 'mob'], [246, 71, 'Sul', 'mob', 'd'], [249, 155, 'Norte', 'mob'], [291, 102, 'Portal', 'go', 'd'], [316, 103, '3 no fim', 'mob', 'u']],
				d: 'A mesma ilha com os mesmos lugares, agora com os monstros crescidos: Corrupt Orc Warrior, Desert Wolf e Phen. Mate os 74 e use o portal do leste.',
				dica: 'Orc é Earth, lobo é Fire e Phen é Water. Refaça o mesmo caminho da primeira ilha.' },
			{ t: '3ª ilha: a conversa congelante', m: 2, p: [[45, 68, 'Você chega', 'go', 'l'], [64, 74, 'Vrid', 'npc', 'u'], [72, 74, 'Zeith', 'npc', 'u'], [70, 67, 'Ankou', 'boss', 'd']],
				d: 'Chegue perto de Vrid para começar. A conversa dura 1 minuto e 20 segundos. Perto do fim, Ankou congela todo o grupo por uns 17 segundos.',
				dica: 'O gelo sempre pega e não machuca: ele acaba 10 segundos antes da luta. Refaça as bênçãos depois dele.' },
			{ t: 'Três levas de 27', m: 2, p: [[70, 86, '27 por leva', 'mob', 'r'], [64, 74, 'Vrid', 'npc', 'd']],
				d: 'Ao norte de Vrid nascem 27 Corrupt Orc Zombies, depois 27 Verits e 27 Megalodons. A leva seguinte vem 5 segundos depois que a anterior acaba.',
				dica: 'Todos são Undead e nascem em três fileiras juntas, entre 62,80 e 78,92: golpe em área de Holy ou Fire limpa rápido.' },
			{ t: 'Chefe: Grim Reaper Ankou', m: 2, boss: true, p: [[70, 67, 'Ankou', 'boss', 'd'], [64, 74, 'Vrid', 'npc', 'u'], [72, 74, 'Zeith', 'npc', 'u']],
				d: 'Ele desce no meio da clareira 8 segundos depois da última leva, com 50 milhões de HP. Vrid e Zeith continuam congelados e não ajudam.',
				dica: 'Quando ele começar uma conjuração longa, afaste-se: é o cometa.' },
			{ t: 'Fale com Vrid', m: 2, p: [[64, 74, 'Vrid', 'npc', 'u']],
				d: 'Espere uns 25 segundos até Vrid dizer que quer dar uma coisa a você. Então cada pessoa clica nele: recebe 1 Token Of Hero e volta para a caverna.',
				dica: 'Não saia por outro meio antes disso. Sem falar com Vrid, você fica sem o Token e a Morse\'s Cave não abre para você.' }
		],
		chefes: new Map([
			[3029, { papel: 'O ceifador de Morocc', fases: [], resumo: 'Na luta ele se chama Grim Reaper Ankou. É Undead 4: Holy e Fire ferem muito mais. Não tem escudo nem cura.', golpes: [
				['Comet', 'Conjura por 10 segundos e derruba um cometa em cima dele mesmo. Fere, empurra e queima quem está a até 9 células.', 'Tem bastante tempo: afaste-se mais de 9 células, ou termine a luta antes.', 2],
				['Dragon Fear', 'Depois de 3 segundos, todos em 14 células ficam atordoados, calados, confusos ou sangrando.', 'Imunidade a atordoamento ajuda quem fica na frente.', 1],
				['Dark Cross', 'Golpe duplo do tipo Dark, que também pode cegar.', 'Resistência a Dark.', 1]] }]
		]),
		premios: [
			['Do Vrid, no fim', [[6684, '1 para cada pessoa']]]
		],
		troca: ['Para que serve o Token Of Hero', 'Na mesma caverna, o Hero Token Exchanger (moro_cav 32,73) troca 30 por um Hero Ring. Byrnes, em 34,65, encanta os 4 espaços do anel de graça e cobra 3 Tokens para limpar.', [6684, 2981]]
	},
	26: {   // npc/re/instances/MorseCave.txt e merchants/moro_cav_exchange.txt
		frase: 'Dentro da mente de Morocc, o grupo é separado e precisa aguentar.',
		historia: [
			'O exército rastreou Morocc até uma flor vermelha na caverna. O Senior Tracker achou o esconderijo, mas é um batedor e precisa de alguém que entre e lute.',
			'Quem recebe você é Ankou, o ceifador. O mundo lá dentro é a mente de Morocc, que ainda não recuperou as forças e deixa a luta para os soldados.',
			'Ele separa o grupo, prende os corpos e se alimenta das almas. No fundo está o Necromancer, que cuida da volta dele.'
		],
		antes: [['warn', 'Entrou, não volta mais', 'A Red Flower fica fechada para quem já entrou. Morrer e ir para o ponto salvo tira você de vez: espere alguém reviver.'], ['warn', 'Sem o líder, ninguém avança', 'Os portais entre as salas só respondem a ele e levam todos juntos. Proteja o líder.']],
		mapas: [['1@rev', 'O corredor e a primeira sala', 200, 18, 90, 110], ['1@rev', 'As duas salas', 200, 18, 64, 110], ['1@rev', 'A sala do sul', 200, 17, 31, 33], ['1@rev', 'A sala do Necromancer', 200, 95, 31, 33]],
		etapas: [
			{ t: 'Abra a Red Flower', m: 0, p: [[26, 181, 'Você chega aqui', 'go', 'd']],
				d: 'O líder fala com o Senior Tracker e escolhe "Yes.". Depois, cada um clica na Red Flower, ao lado (moro_cav 57,69), e escolhe "Enter the Red Flower.".',
				dica: 'O Senior Tracker não atende quem está com a mochila cheia. Leve cura para mais de 6 minutos de luta quase sem pausa.' },
			{ t: 'O corredor dos Ghouls', m: 0, p: [[31, 181, 'Você', 'go', 'd'], [38, 181, '3', 'mob', 'u'], [54, 181, '3', 'mob', 'u'], [70, 181, '3', 'mob', 'u']],
				d: 'Ande para leste. Depois de 6 segundos aparecem 9 Morocc\'s Ghouls no corredor. Mate todos: Ankou surge, fala por 18 segundos e o corredor inteiro vira portal.',
				dica: 'Fique no corredor durante a conversa: quem está nele é levado sozinho para a sala seguinte.' },
			{ t: 'Weakened Morocc', m: 0, boss: true, p: [[103, 177, 'Você chega', 'go', 'd'], [111, 178, 'Morocc', 'boss', 'u']],
				d: 'A conversa leva uns 27 segundos e ele nasce com 1,8 milhão de HP. Só bate de perto. Quando cai, fala por mais 18 segundos e o líder é levado, com todos juntos.',
				dica: 'Use essa pausa para as bênçãos: a etapa seguinte começa assim que vocês chegam.' },
			{ t: 'O grupo é separado: aguente 3 minutos', m: 1, p: [[34, 120, '1º, 3º, 5º...', 'npc'], [112, 118, '2º, 4º, 6º...', 'npc'], [33, 128, 'Leva', 'mob', 'u'], [42, 120, 'Leva', 'mob'], [103, 117, 'Leva', 'mob', 'r'], [112, 126, 'Leva', 'mob', 'u']],
				d: 'Metade vai para a sala da esquerda e metade para a da direita, pela ordem na lista do grupo. Cada sala recebe 42 monstros em 3 minutos, quase sempre 4 a cada 20 segundos, dos quatro lados.',
				dica: 'No fim dos 3 minutos, 20 vivos em qualquer uma das salas expulsa todos para Prontera, sem prêmio. Ponha quem mata rápido dos dois lados. Sozinho, só a esquerda vale.' },
			{ t: 'Todos juntos: mais 3 minutos', m: 2, p: [[34, 57, 'Leva', 'mob', 'u'], [43, 48, 'Leva', 'mob'], [33, 38, 'Leva', 'mob', 'd'], [24, 48, 'Leva', 'mob', 'u']],
				d: 'O líder é levado para a sala do sul, com o grupo inteiro. São 56 monstros, de 6 a 8 por leva, a cada 25 segundos: Ghouls, Archer Skeletons e Verits.',
				dica: 'A regra é a mesma: menos de 20 vivos no fim. Matar tudo antes não adianta o relógio. A alma imóvel no centro de cada sala é enfeite: não bata nela.' },
			{ t: 'Necromancer, primeira forma', m: 3, boss: true, p: [[103, 48, 'Você chega', 'go', 'r'], [112, 48, 'Necromancer', 'boss', 'u']],
				d: 'Mais 27 segundos de conversa e ele nasce com 4 milhões de HP. Solta magia de fogo, gelo e raio sem parar. Mate para chamar a forma verdadeira.',
				dica: 'Imunidade a congelar poupa muito tempo aqui e na forma seguinte.' },
			{ t: 'Chefe: Morocc Necromancer', m: 3, boss: true, p: [[112, 48, 'Necromancer', 'boss', 'u'], [112, 57, 'Leva', 'mob', 'u'], [102, 48, 'Leva', 'mob', 'r'], [121, 47, 'Leva', 'mob'], [112, 38, 'Leva', 'mob', 'd']],
				d: 'Volta uns 15 segundos depois, com 80 milhões de HP, e não sai do lugar. A cada 25 segundos chama uma leva pelos cantos. Quando ele cai, os soldados somem.',
				dica: 'Fique perto dele na morte: a missão só conta para quem está a até 14 células.' },
			{ t: 'Saia e conte ao Senior Tracker', m: 3, p: [[112, 56, 'Portal', 'go', 'u']],
				d: 'Ankou aparece, fala por uns 15 segundos e o portal abre. Clique nele e escolha "Yes.". Na caverna, cada um fala com o Senior Tracker (61,69) e recebe 1 Token Of Hero.',
				dica: 'A espera até a próxima vez só começa a contar nessa conversa. Fale com ele no mesmo dia. É ela também que abre a missão do Temple of the Demon God.' }
		],
		chefes: new Map([
			[3000, { papel: 'O sacerdote de Morocc', fases: [], resumo: 'Fica parado no centro e alcança 12 células. É Earth 4: Fire fere muito mais. A primeira forma, com 4 milhões de HP, não aparece nesta lista.', golpes: [
				['Morocc\'s Wraith', 'Um ou dois por leva. Assim que alcança alguém, conjura por 1,7 segundo e explode, com dano igual à vida que ainda tem: até 100 mil.', 'Mate antes que encostem, ou saia de perto: a explosão pega 5 células e ignora defesa.', 2],
				['Meteor Storm', 'Quinze meteoros numa área de 16 células, sem conjurar, a cada 5 a 10 segundos.', 'Resistência a Fire e cura constante. Não dá para fugir dentro da sala.', 2],
				['Jack Frost', 'Fere e congela todos a até 9 células dele.', 'Imunidade a congelar, ou lute a 10 células ou mais.', 1],
				['Levas sem fim', 'A cada 25 segundos vêm de 2 a 7 soldados, até juntar uns 40.', 'Bata no chefe com golpe em área: some tudo quando ele cai.', 1],
				['You can\'t kill me!', 'A cada 30 segundos, se estiver abaixo de 3 milhões de HP, volta para 3 milhões.', 'Guarde um golpe forte para tirar os últimos 3 milhões de uma vez.', 1],
				['Critical Wound', 'Corta as curas que você recebe por 30 segundos.', 'Cure antes de ficar no limite.', 1]] }]
		]),
		premios: [
			['Do Senior Tracker, na volta', [[6684, '1 para quem estava perto quando o chefe caiu']]]
		],
		troca: ['Para que serve o Token Of Hero', 'Na mesma caverna, o Hero Token Exchanger (moro_cav 32,73) troca 30 por um Hero Ring. Byrnes, em 34,65, encanta os 4 espaços do anel de graça e cobra 3 Tokens para limpar.', [6684, 2981]]
	},
	27: {   // npc/re/instances/TempleOfDemonGod.txt e quests/quests_14_3_bis.txt
		frase: 'Morroc quer virar deus. Alguns chefes se curam se você bater forte.',
		historia: [
			'No fundo da caverna, uma árvore idêntica a Yggdrasil tranca a entrada de um templo. Nidhogg, a guardiã, abre passagem entre uma respiração e outra dela.',
			'Lá dentro, Morroc usa o corpo de um menino. Ele deixou você matar o corpo antigo de propósito, porque queria renascer como criador de um mundo novo.',
			'Esse mundo só existe na mente dele, e o mesmo dia se repete sem fim. Por isso, sempre há um templo para derrubar outra vez.'
		],
		antes: [['info', 'O comandante exige a Morse\'s Cave', 'Hibba Agip só dá a missão depois que você contou uma Morse\'s Cave ao Senior Tracker. Cada pessoa precisa da própria missão.'], ['info', 'Três missões na mesma viagem', 'Com a do comandante em mãos, pegue em moro_vol a do Adjutant Abidal (110,90) e, se a história já permitir, a do Hishieh (95,108). Cada uma dá mais uma caixa.'], ['info', 'Morreu? Dá para voltar', 'Toque na árvore de novo. Os portais já abertos continuam abertos. Se o templo ficar vazio por 5 minutos, ele fecha.']],
		mapas: [['1@eom', 'A entrada do templo', 240, 74, 10, 54, 0, 20], ['1@eom', 'A sala central', 240, 86, 109, 26, 0, 20], ['1@eom', 'O ninho de gelo', 240, 12, 81, 74, 0, 20], ['1@eom', 'O campo de lava', 240, 114, 84, 78, 0, 20], ['1@eom', 'O altar', 240, 80, 172, 44, 0, 20]],
		etapas: [
			{ t: 'Entre pela árvore', m: 0, p: [[101, 16, 'Você chega aqui', 'go', 'd'], [101, 43, 'Ahat', 'npc', 'u']],
				d: 'Com a missão do Commander Hibba Agip, o líder fala com a Guardian Nidhogg e escolhe "Enter now.". Depois, cada um toca na árvore ao lado (moro_cav 45,75) e escolhe "Enter.".',
				dica: 'Leve imunidade a congelar: a aranha e o chefe final congelam todos em 14 células.' },
			{ t: 'As almas de Ahat e Shnaim', m: 0, p: [[102, 30, 'Ahat', 'boss', 'l'], [102, 40, 'Shnaim', 'boss', 'l'], [98, 56, 'Globo Shnaim', 'npc', 'r'], [104, 56, 'Globo Ahat', 'npc', 'l'], [101, 58, 'Portal', 'go', 'u']],
				d: 'O líder conversa com Ahat e todos voltam para a entrada. Mate os 10 inimigos: os dois apóstolos e 8 fragmentos. Depois, o líder clica nos dois globos e espera 10 segundos parado em cada um.',
				dica: 'As almas caem direto na mochila do líder. Se ele estiver longe, ou sem espaço, elas se perdem e o portal nunca abre: seria preciso recomeçar. Ele deve lutar perto dos dois.' },
			{ t: 'O menino no centro', m: 1, p: [[98, 115, 'Você chega', 'go', 'd'], [100, 122, 'Menino', 'npc', 'l'], [94, 120, 'Nidhogg', 'npc', 'u'], [91, 120, 'Portal do gelo', 'go', 'd']],
				d: 'O líder fala com o Strange Boy. Fechada a conversa, Loki, Nidhogg e Morroc discutem por quase 1 minuto e o portal do gelo abre.',
				dica: 'Antes de sair, o líder pode falar com Nidhogg: ela vira mercenária dele por 30 minutos, uma vez a cada 3 horas. É preciso dispensar outra mercenária antes.' },
			{ t: 'O ninho e a Brinaranea', m: 2, boss: true, p: [[61, 88, 'Você chega', 'go', 'l'], [44, 97, 'Aranhas', 'mob', 'r'], [22, 116, 'Aranhas', 'mob', 'd'], [53, 134, 'Aranhas', 'mob', 'l'], [38, 123, 'Brinaranea', 'boss', 'r'], [40, 140, 'Cristais', 'loot', 'u'], [59, 147, 'Nidhogg', 'npc', 'u'], [67, 149, 'Portal', 'go', 'l']],
				d: 'Suba para noroeste. Ela nasce 3 segundos depois que alguém chega perto. Os 8 cristais azuis do caminho dão 1 Frost Crystal cada, só para quem clicar primeiro.',
				dica: 'Bater muito sem matar enche o HP dela (veja a ficha). O portal da saída dá primeiro a EXP e fecha a conversa: pise nele de novo para sair.' },
			{ t: 'Morroc abre o portal de fogo', m: 1, p: [[98, 115, 'Você chega', 'go', 'd'], [100, 122, 'Morroc', 'npc', 'u'], [104, 120, 'Portal de fogo', 'go', 'd']],
				d: 'De volta ao centro, o líder fala com Morroc outra vez. A conversa é curta e o portal de fogo abre na hora, à direita.',
				dica: 'Se você luta de perto, prepare-se para trocar de ataque: o próximo chefe devolve parte do dano.' },
			{ t: 'O campo de lava e o Muspellskoll', m: 3, boss: true, p: [[132, 93, 'Você chega', 'go', 'd'], [148, 98, '9 Kasas', 'mob', 'l'], [156, 117, '1ª parada', 'boss', 'r'], [180, 129, '2ª parada', 'boss', 'l'], [168, 121, '3ª parada', 'boss', 'd'], [151, 155, 'Nidhogg', 'npc', 'l'], [147, 156, 'Portal', 'go', 'r']],
				d: 'Nove Frenzied Kasas aparecem em 15 segundos e o lobo vem com a última. Cinco segundos depois ele passa pelas duas poças de lava, volta para 168,121 e fica de vez.',
				dica: 'A cura da lava é pequena, menos de 100 mil por poça. Só gaste Frost Crystal nas poças (154,119 e 182,129) se o seu dano for baixo. Cada um esfria a poça por 2 minutos.' },
			{ t: 'O jovem abre o altar', m: 1, p: [[98, 115, 'Você chega', 'go', 'd'], [98, 123, 'Jovem', 'npc', 'r'], [98, 127, 'Portal', 'go', 'l']],
				d: 'Agora é só o líder chegar perto do Strange Young Man. Em 8 segundos, o portal do altar abre atrás dele.',
				dica: 'A luta começa 2 segundos depois que o primeiro entra. Faça as bênçãos aqui e entrem juntos.' },
			{ t: 'O Demigod', m: 4, boss: true, p: [[102, 186, 'Você chega', 'go', 'd'], [101, 194, 'Demigod', 'boss', 'l'], [101, 207, 'Na 2ª fase', 'boss', 'u'], [114, 198, 'Genesis', 'mob', 'u'], [86, 199, 'Sabbath', 'mob', 'u']],
				d: 'Abaixo de 40 milhões de HP, ele vai para o norte e fica parado sem atacar. Morroc of the Genesis e of the Sabbath aparecem nos lados. Mate os dois para ele voltar ao centro.',
				dica: 'Ele desfaz dano alto a cada 6 segundos, a menos que morra (veja a ficha). Se você derruba 80 milhões em 6 segundos, pula tudo isso.' },
			{ t: 'Chefe final: Despair God Morroc', m: 4, boss: true, p: [[101, 194, 'Morroc', 'boss', 'u'], [103, 194, 'Nidhogg depois', 'npc', 'd']],
				d: 'Nasce no centro do altar 12 segundos depois que o Demigod cai, com 120 milhões de HP. Este não desfaz o seu dano: bata com tudo.',
				dica: 'Fique perto quando ele cair: a missão só conta para quem está a até 14 células.' },
			{ t: 'Volte e receba', m: 4, p: [[103, 194, 'Nidhogg', 'npc', 'u']],
				d: 'Cada um fala com Nidhogg, que aparece onde Morroc caiu, e escolhe "Exit.": ela manda você para moro_vol. Lá, entregue a missão ao Commander Hibba Agip (108,88), a poucos passos.',
				dica: 'A espera até a próxima vez só começa quando você entrega ao comandante. Passe também em Abidal e Hishieh.' }
		],
		chefes: new Map([
			[3105, { papel: 'O primeiro servo', fases: [], resumo: 'Luta com 5 milhões de HP, ao lado de Shnaim e de 8 fragmentos de Morroc. A alma dele abre o templo.', golpes: [
				['A alma', 'Vai direto para a mochila do líder, se ele estiver a até 14 células.', 'O líder luta perto dele e com espaço na mochila.', 2],
				['Os fragmentos dele', 'Quatro anjos que cortam bênçãos, amaldiçoam em área, refletem magia e bloqueiam ataque de longe.', 'Têm só 64 mil de HP: limpe com golpe em área logo no começo.', 1]] }],
			[3106, { papel: 'O segundo servo', fases: [], resumo: 'Também luta com 5 milhões de HP. É Ghost 3: golpe neutro fere pouco, use elemento.', golpes: [
				['A alma', 'A segunda chave: também vai direto para a mochila do líder.', 'Os dois precisam cair com o líder por perto.', 2],
				['Os fragmentos dele', 'Quatro Ghosts que curam os outros sem parar e dão Assumptio.', 'Mate esses quatro primeiro. Têm 77 mil de HP.', 1]] }],
			[3091, { papel: 'A aranha de gelo', fases: [86, 73, 61, 27], resumo: 'É Water 3: use Wind. O HP só enche quando ela apanha muito e sobrevive, então ou mata num golpe só ou vai com calma.', golpes: [
				['Cura total', 'A cada 3 segundos, se perdeu mais de 2 milhões, enche o HP inteiro.', 'Os primeiros 5 segundos são livres: mate nesse tempo. Não deu? Bata devagar, menos de 2 milhões a cada 3 segundos.', 2],
				['Wide Freeze', 'Congela todos em 14 células ao nascer e no começo de quase todo combo, mais ou menos a cada 15 segundos.', 'Imunidade a congelar. Sem ela, você passa a luta parado.', 2],
				['Raios em volta', 'Depois do gelo vêm Thunder Storm nas diagonais, Lord of Vermilion ou Jupitel Thunder.', 'Resistência a Wind. Congelado, você leva mais dano de raio.', 1],
				['Filhotes', 'Perto de 70, 60 e 50 milhões de HP, pode chamar 5 Frost Spiders que prendem com teia.', 'Golpe em área: 156 mil de HP cada.', 1],
				['Minas de gelo', 'Abaixo de 22 milhões, espalha 25 minas invisíveis até 6 células dela, por uns 13 segundos. Repete.', 'Afaste-se 10 células até sumirem, ou termine a luta.', 1]] }],
			[3092, { papel: 'O lobo que engoliu o sol', fases: [81, 72, 65, 54], resumo: 'É Fire 3: use Water. Aqui pode bater com toda a força, porque a cura dele nunca passa de uns 400 mil.', golpes: [
				['Escudo que devolve', 'Depois de passar pela lava, devolve 13% do dano que leva de perto, por até 5 minutos.', 'Bata de longe. Com dano muito alto de perto, 13% basta para matar você.', 2],
				['Raiva', 'Se perde mais de 1 milhão em 3 segundos, solta duas chuvas de 15 meteoros e se cura um pouco.', 'Resistência a Fire e cura pronta. O dano compensa: continue.', 2],
				['Volta à lava', 'Perto de 45, 40, 36 e 30 milhões de HP, pode refazer o passeio pelas poças.', 'Espere em 168,121: é onde ele volta.', 1],
				['Fire Storm', 'Queima quem está a até 3 células: 2 mil de HP por segundo, por 10 segundos.', 'Usar um Frost Crystal apaga o fogo do corpo.', 1],
				['Wide Silence', 'A cada 30 segundos, cala todos em 14 células.', 'Green Potion ou imunidade a silêncio.', 1]] }],
			[3096, { papel: 'O menino que se diz deus', fases: [50, 37], resumo: 'É Holy 3: Dark fere mais. A luta gira em torno da cura dele: todo dano alto que não mata é jogado fora.', golpes: [
				['Cura tripla', 'A cada 6 segundos, se perdeu mais de 1 milhão, recupera quase o triplo do que perdeu.', 'Ou tira todo o HP que resta dentro de 6 segundos, ou fica abaixo de 1 milhão a cada 6 segundos.', 2],
				['Escudo que devolve', 'Depois de um dos combos, devolve 13% do dano que leva de perto.', 'Bata de longe, ou pare até ele mudar de fase.', 2],
				['Teia e combos', 'A cada 10 segundos prende quem está a até 7 células e solta meteoros, raios em anéis ou Lord of Vermilion.', 'Lute a 8 células ou mais. Resistência a Fire e Wind.', 2],
				['Parado no norte', 'Na segunda fase ele não ataca e recupera até 110 mil a cada 2 segundos. A cura tripla continua valendo.', 'É a melhor hora: restam menos de 40 milhões e ele não reage. Se der para tirar tudo em 6 segundos, tire.', 0],
				['Kasas', 'Depois da segunda fase, abaixo de 30 milhões, chama 4 Frenzied Kasas em volta.', 'Golpe em área: quase mortas, elas podem explodir.', 1]] }],
			[3098, { papel: 'Lado direito, 2ª fase', fases: [80, 68, 40, 30], resumo: 'Tem 3,3 milhões de HP e é Dark 4: use Holy. Abaixo de 2,2 milhões, chama o Sabbath do outro lado.', golpes: [
				['Ordem da morte', 'Se o Sabbath cair primeiro, este volta para 3 milhões de HP e chama outro.', 'Mate este primeiro, de preferência de uma vez: se cair antes de chamar o Sabbath, a fase acaba na hora.', 1],
				['Earthquake', 'Abaixo de 40%, conjura por 2 segundos e treme 13 células em volta.', 'Não deixe ele vivo com pouco HP: termine em um golpe.', 2],
				['Dragon Fear', 'Abaixo de 30%, atordoa, cala, confunde ou faz sangrar.', 'Imunidade a atordoamento.', 1]] }],
			[3099, { papel: 'Lado esquerdo, 2ª fase', fases: [80, 60, 50, 40], resumo: 'Nasce com 1,45 milhão de HP. Quando o Genesis cai, passa a ter 1 milhão e solta meteoros a cada 5 segundos.', golpes: [
				['Hell\'s Judgement', 'Abaixo de 60%, golpe em 14 células que também pode amaldiçoar.', 'Um golpe forte acaba com ele antes disso.', 2],
				['Sono e pedra', 'Põe para dormir todos em 14 células e petrifica o alvo.', 'Imunidade a sono e a pedra, ou alguém longe para acordar o grupo.', 1],
				['Wide Soul Drain', 'Abaixo de 50%, tira o SP de quem está a até 13 células.', 'Guarde poção de SP.', 1]] }],
			[3097, { papel: 'Chefe final', fases: [80, 70, 50], resumo: 'É Dark 2: use Holy. Não tem cura por dano alto, então é a hora de gastar tudo que você guardou.', golpes: [
				['Combo de fogo e raio', 'A cada 10 segundos sorteia um combo: teia, Fire Storm e 15 meteoros, ou anéis de raio que chegam a 16 células.', 'A teia pega 7 células. Fique a 8 ou mais e resista a Fire e Wind.', 2],
				['Gelo e quatro raios', 'Teia, congela 14 células e solta quatro Lord of Vermilion em volta, e mais um 6 segundos depois.', 'Imunidade a congelar.', 2],
				['I\'ll take your life', 'Suga quem está a até 13 células: cada golpe tira 15% do seu HP máximo e cura ele no mesmo tanto.', 'Afaste-se 14 células ou cure logo em seguida. Defesa não ajuda.', 2],
				['Earthquake', 'Abaixo de 50%, 1 segundo de conjuração e um tremor em 13 células.', 'É raro, mas divide o dano entre quem está na área: fiquem juntos ou longe.', 2],
				['Evil Land e Vampire Gift', 'Abaixo de 80%, rouba vida em área. Abaixo de 70%, cria um chão que fere você e cura ele.', 'Saia de cima da mancha escura.', 1]] }]
		]),
		premios: [
			['Do Commander Hibba Agip', [[22567, '1 para cada pessoa, com EXP'], [6715, 'só na primeira vez: Nidhogg, em moro_vol 94,110, troca por 10% a mais de EXP no servidor por cerca de 1 hora']]],
			['Das duas missões extras', [[22567, 'Abidal: Brinaranea e Muspellskoll'], [22567, 'Hishieh: 3 manas de cada cor']]],
			['No ninho de gelo', [[22566, '8 cristais, 1 para quem clicar em cada um']]]
		],
		troca: ['As manas do Hishieh', 'São bolinhas brancas, vermelhas e amarelas, 3 de cada, que passeiam pelo templo e voltam 5 segundos depois de cair. Têm 30 de HP e perdem 1 por acerto: use golpe de muitos acertos.', [22567]]
	},
	28: {   // npc/re/instances/CentralLaboratory.txt
		frase: 'Volte ao dia do experimento que rasgou a dimensão.',
		historia: [
			'Em Verus, um explorador quer saber como uma civilização de 500 anos atrás tinha tecnologia melhor que a de hoje. Ele tem uma máquina de viajar no tempo e nenhuma vontade de usá-la.',
			'Você entra no passado como assistente, no dia em que quatro cientistas ligam um acelerador de partículas. Eles só querem terminar logo e comer frango.',
			'O computador central decide seguir com o teste por conta própria. A cada tentativa, algo de outra dimensão atravessa.'
		],
		antes: [
			['warn', 'Quem sai não volta', 'Se você morrer e voltar ao ponto salvo, a entrada recusa até a espera acabar.'],
			['warn', 'Não dome os monstros', 'A criatura domada não conta como morta, e a dungeon para ali.']
		],
		mapas: [['1@lab', 'Corredor de entrada', 140, 22, 0, 104], ['1@lab', 'Sala do código', 140, 21, 13, 36], ['1@lab', 'Caminho até o acelerador', 140, 20, 39, 84], ['1@lab', 'O acelerador de partículas', 140, 50, 48, 76]],
		etapas: [
			{ t: 'Abra a fenda em Verus', m: 0, p: [[120, 30, 'Você chega', 'go', 'l']],
				d: 'O líder fala com o Civilization Explorer e escolhe "Produce a crack of time". Depois, cada um entra pelo portal ao lado dele.',
				dica: 'Na primeira conversa, responda "Interesting. Have there been any results?" e "Ok.", ou ela termina.' },
			{ t: 'Passe por três portas', m: 0, p: [[104, 34, 'Pesquisador', 'npc', 'u'], [102, 28, 'Porta', 'go', 'd'], [80, 28, 'Porta', 'go', 'd'], [58, 28, 'Porta', 'go', 'd']],
				d: 'O líder fala com o Probationary researcher e responde "Yes.". Em 9 segundos as três portas abrem. Siga para oeste até a última sala.',
				dica: 'As portas só vão num sentido: junte o grupo antes de passar.' },
			{ t: 'Descubra o código do dia', m: 1, p: [[45, 32, 'Senior Researcher', 'npc', 'd']],
				d: 'O Senior Researcher diz o código de hoje: some o mês e o dia e multiplique por 5. Ele tem de ser digitado em binário, nos oito interruptores atrás dele.',
				dica: 'Exemplo: em 26/12, 26 + 12 = 38, e 38 x 5 = 190. Vale a data do servidor, então confira com ele.' },
			{ t: 'Ligue os oito interruptores', m: 1, p: [[37, 37, '1 a 4', 'npc', 'u'], [46, 37, '5 a 8', 'npc', 'u'], [34, 37, 'Main Switch', 'npc', 'r'], [29, 38, 'Porta', 'go', 'd']],
				d: 'Da esquerda para a direita, eles valem 128, 64, 32, 16, 8, 4, 2 e 1. Ponha em "ON" os que somam o código e deixe os outros em "OFF". Depois clique no Main Switch e espere 6 segundos.',
				dica: 'Para 190: ligue 1, 3, 4, 5, 6 e 7 (128 + 32 + 16 + 8 + 4 + 2). Qualquer um pode mexer, e errar só custa tentar de novo.' },
			{ t: 'Suba até o acelerador', m: 2, p: [[29, 43, 'Você chega', 'go', 'd'], [48, 82, 'Porta', 'go', 'r'], [58, 82, 'Entrada', 'go', 'd'], [80, 89, 'Cientistas', 'npc', 'u']],
				d: 'Passe pela porta do canto oeste, suba e entre à direita. A cena começa sozinha quando alguém chega perto dos quatro cientistas.',
				dica: 'Também não dá para voltar por estas portas.' },
			{ t: '1ª criatura', m: 3, boss: true, p: [[80, 89, 'Cientistas', 'npc', 'r'], [90, 88, 'Criatura', 'boss', 'u']],
				d: 'São 2 minutos e meio de conversa. Aí surge no centro do anel uma "Unidentified creature", que é um chefe sorteado: Baphomet, Osiris, Maya, Dracula, Doppelganger e outros 8.',
				dica: 'Os cientistas não apanham e não lutam. Nas três rodadas, cerca de 1 vez em 7 vem um monstro menor, como Angeling ou Ghostring.' },
			{ t: '2ª criatura', m: 3, boss: true, p: [[90, 88, 'Criatura', 'boss', 'u']],
				d: 'A próxima vem perto de 1 minuto e meio depois que a primeira cai. O sorteio sobe de nível: Dark Lord, Lord of the Dead, Thanatos, Pharaoh, Ktullanux e outros 7.',
				dica: 'A tela conta os 5 segundos finais. Refaça as bênçãos enquanto os cientistas discutem.' },
			{ t: '3ª criatura', m: 3, boss: true, p: [[90, 88, 'Criatura', 'boss', 'u']],
				d: 'Espere quase 3 minutos. O computador é desligado, todos comemoram, e ele liga de novo. Agora o sorteio é entre Ifrit, Beelzebub, Randgris, Detardeurus, Gloom, Kiel, Kades e outros 6.',
				dica: 'Não saia quando disserem que acabou: "CODE NAME - DESCENT" é o aviso de que a última vem aí.' },
			{ t: 'Saia pelo leste', m: 3, p: [[90, 88, 'Centro', 'go', 'u'], [123, 88, 'Portal', 'go', 'r']],
				d: 'O portal de volta a Verus abre no lado leste da sala, 1 minuto e meio depois da última morte.',
				dica: 'Não há baú nem prêmio no fim: pegue o que as três criaturas deixaram e pode sair.' }
		],
		chefes: new Map([
			[1779, { papel: 'Só na 2ª rodada', fases: [80, 30], resumo: 'Gelo puro. Abaixo de 80% congela todos em volta a cada 20 segundos.', golpes: [
				['Wide Freeze', 'Abaixo de 80%, congela quem estiver a até 14 células.', 'Imunidade a congelamento para quem fica na frente.', 2],
				['Storm Gust e Frost Nova', 'Nevasca onde você está e gelo em volta dele.', 'Saia da área. Resistência a Water ajuda.', 1],
				['Dispell', 'Tira suas bênçãos a cada 15 segundos.', 'Não gaste consumível caro antes dele.', 1]] }],
			[1734, { papel: '3ª rodada', fases: [80, 30], resumo: 'Bloqueia de tudo um pouco e cala o grupo.', golpes: [
				['Wide Silence', 'Abaixo de 80%, cala todos em 14 células a cada 25 segundos.', 'Cura de silêncio, ou não dependa de skill nessa hora.', 1],
				['Pneuma', 'Levanta quando é atacado de longe.', 'Use magia ou leve a luta para fora da nuvem.', 1],
				['Safety Wall', 'Bloqueia golpes de perto, bem mais vezes abaixo de 30%.', 'Puxe ele para fora da parede.', 1]] }],
			[1719, { papel: '3ª rodada', fases: [80, 30], resumo: 'Dragão com magia de fogo e raio em área. Devolve dano de quem bate de perto.', golpes: [
				['Meteor e Vermilion', 'Solta uma ou outra com frequência, meio segundo de conjuração.', 'Saia da área e volte.', 2],
				['Reflect Shield', 'Devolve 25% do dano físico de perto.', 'Bata de longe, com magia, ou com o HP cheio.', 2],
				['Dragon Fear', 'Abaixo de 80%, pode atordoar, calar, confundir ou fazer sangrar.', 'Imunidade a atordoamento.', 1]] }],
			[1768, { papel: '3ª rodada', fases: [30], resumo: 'Bate em área e fica acompanhado de lacaios.', golpes: [
				['Magnum Break e Sightrasher', 'Fogo em volta dele. Com 2 ou mais batendo de perto, vem a cada 5 segundos.', 'Resistência a Fire, ou só uma pessoa de perto.', 1],
				['Força aumentada', 'Abaixo de 30%, reforça o próprio ataque a cada 25 segundos.', 'Termine rápido.', 1]] }],
			[1751, { papel: '3ª rodada', fases: [60, 30], resumo: 'Tira bênçãos e, no fim, faz tremer o chão.', golpes: [
				['Earthquake', 'Abaixo de 30%, 1 segundo de conjuração e um tremor forte em volta. Repete a cada 25 segundos.', 'Mate rápido depois dos 30% ou se afaste quando ela parar para conjurar.', 2],
				['Dispell', 'Tira as bênçãos do alvo a cada 30 segundos.', 'Refaça as que seguram você vivo.', 1],
				['Assumptio', 'Abaixo de 60%, aumenta a própria defesa.', 'É aqui que o dano cai. Continue.', 1]] }],
			[2255, { papel: '3ª rodada', fases: [30], resumo: 'O de ataque mais baixo desta rodada. Luta parecida com a do Gloom.', golpes: [
				['Magnum Break e Sightrasher', 'Fogo em volta dele. Com 2 ou mais batendo de perto, vem a cada 5 segundos.', 'Resistência a Fire.', 1],
				['Sangramento', 'Pode fazer o alvo sangrar, e aí o HP não volta sozinho.', 'Leve cura para o sangramento.', 1]] }],
			[1832, { papel: '3ª rodada', fases: [90, 80, 60, 40, 30, 20], resumo: 'O de mais HP. Ganha um golpe novo a cada fase.', golpes: [
				['Earthquake', 'Abaixo de 40%, meio segundo de conjuração e um tremor forte a cada 20 segundos.', 'Guarde o maior dano para passar logo daqui.', 2],
				['Dragon Fear', 'A cada 10 segundos: atordoa, cala, confunde ou faz sangrar.', 'Imunidade a atordoamento e a silêncio.', 1],
				['Fire Breath e Meteor', 'Fogo em linha abaixo de 80% e chuva de meteoros abaixo de 90%.', 'Armadura de Fire ou resistência a Fire.', 2],
				['Full Strip', 'Pode tirar todo o seu equipamento.', 'Full Chemical Protection, ou reequipe na hora.', 1]] }],
			[1874, { papel: '3ª rodada', fases: [80, 50, 3], resumo: 'Já nasce na forma final. Petrifica o grupo e não gosta de magia.', golpes: [
				['Hell\'s Judgement', 'Explosão que atinge todos em 14 células, a cada 5 segundos ou mais.', 'Não adianta recuar pouco: tenha HP de sobra.', 2],
				['Wide Petrify', 'Abaixo de 80%, petrifica todos em 14 células a cada 15 segundos.', 'Imunidade a pedra.', 2],
				['Magic Mirror', 'Quase sempre ligado: 1 em 5 magias volta para quem lançou.', 'Prefira ataque físico.', 1],
				['Pulse Strike', 'Empurra e fere todos perto dele.', 'Volte para cima dele ou bata de longe.', 1]] }]
		]),
		premios: []
	},
	29: {   // npc/re/instances/LastRoom.txt e quests/quests_15_2.txt
		frase: 'O que trancaram atrás desta porta ainda está ligado.',
		historia: [
			'No fundo do bunker de Verus há uma porta que alguém bloqueou pelo lado de fora. Os últimos sobreviventes viveram ali perto, e uma máquina fazia cirurgias neles.',
			'Mark fica na porta; Du, Tamarin e Verity entram com você. Logo na entrada, Verity começa a passar mal e a repetir que precisa voltar.',
			'O sistema de segurança acorda e manda eliminar os invasores. No centro de tudo está T_W_O, a máquina que também não sabe mais quem é.'
		],
		antes: [
			['warn', 'Chegar até Mark exige a investigação do bunker', 'Comece com Du, em verus01 221,65. É uma quest longa e só depois dela a porta abre.'],
			['warn', 'Quem sai não volta', 'Morreu ou saiu, Mark só deixa entrar quando a espera acabar.']
		],
		mapas: [['1@uns', 'Zona 1', 300, 20, 14, 130], ['1@uns', 'Zona 2', 300, 137, 20, 98], ['1@uns', 'Sala de T_W_O', 300, 219, 240, 52]],
		etapas: [
			{ t: 'Peça para Mark abrir a porta', m: 0, p: [[145, 35, 'Você chega', 'go', 'd']],
				d: 'O líder fala com Mark e escolhe "Open door.". Depois, cada um fala com ele e escolhe "Go in.".',
				dica: 'Tem um Gravity Safety Device? Verity, em verus01 123,181, leva você direto para perto de Mark com "Use gravity safety device". Gasta 1.' },
			{ t: 'Verity passa mal', m: 0, p: [[144, 37, 'Verity', 'npc', 'd'], [140, 45, 'Passagem', 'go', 'r']],
				d: 'O líder ouve Verity até o fim. Só então a passagem do norte para de jogar vocês de volta. Atravesse, e o sistema detecta invasores.',
				dica: 'Os inimigos aparecem 10 segundos depois que o primeiro atravessa.' },
			{ t: 'Zona 1: limpe em 5 minutos', m: 0, p: [[135, 54, '6 máquinas', 'mob', 'l'], [127, 60, '6 máquinas', 'mob', 'u'], [87, 69, '6 máquinas', 'mob', 'u'], [63, 96, '6 máquinas', 'mob', 'l'], [50, 53, 'System message', 'mob', 'd']],
				d: 'São 24 Machine Components pelo caminho e uma "System message" sozinha em algum ponto do sudoeste. Todos precisam cair. Se sobrar um depois de 5 minutos, chegam mais 24, e outros 24 aos 10.',
				dica: 'A System message é o que trava todo mundo: fica fora do caminho, tem 100 de HP e perde 1 por acerto. Vá com golpe rápido ou de muitos acertos.' },
			{ t: 'Fale com Tamarin e suba', m: 0, p: [[67, 97, 'Tamarin', 'npc', 'l'], [100, 121, 'Portal', 'go', 'r']],
				d: 'Tamarin aparece no oeste quando o último inimigo cai. O líder ouve até o fim, e o portal do norte abre.',
				dica: 'Se Tamarin não está lá, ainda há inimigo vivo. Confira o canto sudoeste.' },
			{ t: 'Zona 2: não pise nas rachaduras', m: 1, p: [[145, 107, 'Você chega', 'go', 'u'], [175, 95, 'Rachaduras', 'mob', 'd'], [225, 73, 'Rachaduras', 'mob', 'r'], [201, 60, 'Rachadura', 'mob', 'u'], [188, 44, 'Máquinas', 'mob', 'r'], [224, 29, 'Verity', 'npc', 'd']],
				d: 'Há 15 rachaduras no chão. Cada uma em que alguém pisa solta 3 máquinas na sala lá embaixo, por onde vocês vão passar. Siga para leste, desça e volte até Verity.',
				dica: 'Não dá para evitar todas, mas dá para pisar em só 3. As máquinas daqui não precisam morrer.' },
			{ t: 'Atravesse com Verity', m: 1, p: [[224, 29, 'Verity', 'npc', 'u']],
				d: 'Cada um fala com Verity e escolhe "Go inside." para ser levado à última sala.',
				dica: 'Dentro da sala, não fale com Verity antes de todos chegarem: é isso que chama o chefe.' },
			{ t: 'Chefe: T_W_O', m: 2, boss: true, p: [[240, 255, 'Você chega', 'go', 'r'], [242, 253, 'Verity', 'npc', 'd'], [245, 265, 'T_W_O', 'boss', 'u']],
				d: 'Qualquer um fala com Verity e, 4 segundos depois, T_W_O aparece ao norte. Aos 30, 90, 150 e 210 segundos surgem 4 System messages, que curam a máquina quando ela está abaixo da metade.',
				dica: 'Não gaste tempo com as System messages: elas somem quando T_W_O cai. Passe da metade do HP de uma vez.' },
			{ t: 'Volte com Verity e cobre o prêmio', m: 2, p: [[242, 253, 'Verity', 'npc', 'd']],
				d: 'Verity reaparece no mesmo lugar e leva cada um para o bunker. Depois, procure Fruit em verus01 151,173 para trocar a vitória pelo prêmio.',
				dica: 'Um dos itens é o Gravity Safety Device, que poupa a caminhada da próxima vez.' }
		],
		chefes: new Map([
			[3254, { papel: 'A máquina que perdeu a memória', fases: [50], resumo: 'Derruba o grupo com sono e pedra e apaga o SP. Com menos de metade do HP, as System messages passam a curá-la.', golpes: [
				['System messages', 'Quatro de cada vez, até 16. Abaixo de 50% de HP dela, cada uma tenta curar a cada 5 segundos.', 'Guarde o dano alto para a segunda metade. Cada uma tem 100 de HP e perde 1 por acerto.', 1],
				['Wide Sleep e Wide Petrify', 'Põe para dormir ou petrifica todos em 14 células, a cada 15 e 30 segundos.', 'Imunidade aos dois para quem fica na frente. Quem ataca de longe fica a mais de 14 células.', 2],
				['Wide Soul Drain', 'Uma vez por minuto, tira o SP de todos em 14 células.', 'Poção de SP na barra.', 1],
				['Silêncio em quem conjura', 'Se você começar a conjurar nela, quase sempre responde com silêncio.', 'Conjuração instantânea ou cura de silêncio.', 1],
				['Critical Wound', 'Corta a cura que o alvo recebe por 30 segundos.', 'Não espere o HP baixar para se curar.', 1]] }]
		]),
		premios: [['Com Fruit, por cada vitória', [[6827, '1 para cada pessoa'], [6828, '1 para cada pessoa']]]],
		troca: ['Para que servem as peças', 'Fruit, em verus01 151,173, troca 17 Complete Machine Parts por um Runaway Chip, um Broken Chips 01 ou um Broken Chips 02. O Gravity Safety Device paga a viagem direta até Mark, com Verity.', [6827, 6828, 18997, 28326, 28327]]
	},
	30: {   // npc/re/instances/CharlestonCrisis.txt e merchants/enchan_verus.txt
		frase: 'Uma robô se revolta contra a própria fábrica. Leve pólvora.',
		historia: [
			'Charleston, a robô quebrada de Verus, só consegue mexer a cabeça. Ela pede que você entre numa fábrica do passado, a dela, no dia em que tudo deu errado.',
			'Charleston 2 travou durante a manutenção e levou junto o computador central. Os chips viraram monstros, e a segurança ataca qualquer um que passe.',
			'Charleston 1 e o Dr. Ve querem consertar a máquina. Aos poucos se descobre que não foi defeito: Charleston 2 odeia ser robô e quer destruir a fábrica inteira.'
		],
		antes: [
			['warn', 'O líder precisa de 1 Explosive Powder', 'Sem ela, a porta do chefe não abre. Leve de fora. Lá dentro, só 4% dos Steps deixam uma.'],
			['warn', 'Saiu, acabou por hoje', 'A espera começa quando você entra, e a máquina não deixa voltar. Se cair, espere alguém reviver você.'],
			['info', 'São quase 5 minutos de conversa', 'Elas correm sozinhas e não dá para pular. Conte com isso no relógio de 1 hora.']
		],
		mapas: [['1@mcd', 'A entrada e o lado oeste', 300, 4, 46, 250], ['1@mcd', 'Corredores do sul e do leste', 300, 38, 6, 260], ['1@mcd', 'Do portão 4 ao laboratório', 300, 92, 161, 126], ['1@mcd', 'A fábrica', 300, 34, 48, 192], ['1@mcd', 'O laboratório', 300, 100, 173, 76], ['1@mcd', 'O Core', 300, 109, 129, 41]],
		etapas: [
			{ t: 'Aceite o pedido e entre', m: 0, p: [[127, 282, 'Você chega', 'go', 'r'], [127, 277, 'Charleston 1', 'npc', 'd']],
				d: 'Cada um fala com Charleston e aceita ("Sure."). O líder usa a máquina ao lado: "Open the dimensional portal.". Cada um entra com "Enter the Charleston Factory.". Lá dentro, encoste em Charleston 1 e vá até o fim da conversa.',
				dica: 'Qualquer um pode falar com ela. O primeiro guarda só aparece quando a conversa acaba. Se já entrou em outro dia, use a máquina duas vezes: a primeira só libera.' },
			{ t: 'Guardas 1 e 2: o lado oeste', m: 0, p: [[24, 275, 'Guarda 1', 'mob', 'u'], [44, 211, 'Portão 1', 'go', 'l'], [33, 59, 'Guarda 2', 'mob', 'l'], [58, 72, 'Portão 2', 'go', 'u']],
				d: 'Vá para oeste e derrube o Security Robot do fim do corredor. O portão 1 abre mais abaixo. Passe, desça tudo e derrube o 2nd Security Robot: o portão 2 abre ao lado dele.',
				dica: 'Só esses guardas abrem os portões. Os outros robôs aparecem em bando quando você passa e podem ficar para trás.' },
			{ t: 'Guardas 3 e 4: sul e leste', m: 1, p: [[65, 66, 'Você chega', 'go', 'u'], [239, 30, 'Guarda 3', 'mob', 'd'], [104, 50, 'Portão 3', 'go', 'u'], [281, 183, 'Guarda 4', 'mob', 'u'], [218, 211, 'Portão 4', 'go', 'u']],
				d: 'O guarda 3 fica no fim do corredor, a leste, mas o portão 3 abre lá atrás, perto do começo. Volte, passe e siga até o guarda 4, no alto à direita. O portão 4 fica logo adiante.',
				dica: 'Deixe alguém esperando no portão 3 se quiser ganhar tempo. O portão leva um só segundo para abrir depois que o guarda cai.' },
			{ t: 'Chegue ao Dr. Ve', m: 2, p: [[210, 217, 'Você chega', 'go', 'u'], [211, 195, 'Portal', 'go', 'l'], [141, 199, 'Entrada', 'go', 'd'], [116, 213, 'Dr. Ve', 'npc', 'd'], [109, 219, 'Main Computer', 'npc', 'u']],
				d: 'Dê a volta até o portal, siga para oeste pela fábrica e entre no laboratório. O líder encosta no Dr. Ve, ouve a conversa e escolhe "I can help.".',
				dica: 'Tarefa extra de cada um, uma vez por dia: no Main Computer, "Perform the request.", mate 50 Steps e volte nele. Dá 1 milhão de EXP de base, 300 mil de classe e 1 Charleston Parts.' },
			{ t: 'Três Locksteps', m: 3, p: [[121, 217, 'Charleston 1', 'npc', 'u'], [142, 203, 'Saída', 'go', 'l'], [183, 192, 'Lockstep', 'mob', 'u'], [210, 181, 'Lockstep', 'mob', 'd'], [130, 124, 'Lockstep', 'mob', 'd'], [84, 226, 'Lockstep', 'mob', 'u'], [54, 108, 'Lockstep', 'mob', 'd'], [126, 84, 'Lockstep', 'mob', 'r'], [111, 68, 'Lockstep', 'mob', 'd']],
				d: 'O líder fala com Charleston 1, e 7 Locksteps ficam marcados no minimapa. Saia para a fábrica, derrube 3 e volte.',
				dica: 'Os três mais perto da saída são os dois do leste e o que fica logo ao sul. Reúna o grupo no laboratório antes de o líder falar: o portal que traz do portão 4 fecha.' },
			{ t: 'Três geradores', m: 3, p: [[122, 217, 'Charleston 1', 'npc', 'u'], [172, 198, 'Gerador', 'loot', 'u'], [86, 231, 'Gerador', 'loot', 'u'], [126, 84, 'Gerador', 'loot', 'd'], [141, 199, 'Entrada', 'go', 'd']],
				d: 'O líder fala com Charleston 1 e as marcas mudam. Passe por cima dos três geradores, em qualquer ordem. Depois, todos voltam ao laboratório.',
				dica: 'Qualquer pessoa liga um gerador: em grupo, cada um vai a um. O guarda ao lado não precisa cair. Perdeu as marcas? Shalosh, em 77,167, mostra de novo com "I need help.".' },
			{ t: 'A revolta de Charleston 2', m: 4, p: [[123, 217, 'Charleston 1', 'npc', 'u'], [141, 214, 'Charleston 2', 'npc', 'd']],
				d: 'O líder fala com Charleston 1 e depois com Charleston 2. São 52 segundos de robôs em ondas, 40 ao todo. No fim vêm três N-TYPE: derrube os três e o líder fala com Charleston 2 de novo.',
				dica: 'As portas trancam durante a luta: quem ficou fora não entra. Só os três últimos N-TYPE contam. O N-TYPE que vem no meio das ondas é outro e pode ficar.' },
			{ t: 'Abra a porta do Core', m: 3, p: [[141, 199, 'Saída', 'go', 'u'], [127, 129, 'Charleston 2', 'npc', 'r'], [132, 129, 'Charleston 1', 'npc', 'l'], [130, 127, 'Porta', 'go', 'd']],
				d: 'Saia do laboratório e desça até o meio da fábrica. Chegue perto de Charleston 2 e espere 57 segundos de conversa. Então o líder fala com Charleston 1 e entrega 1 Explosive Powder: a porta abre.',
				dica: 'Só vale a pólvora que está com o líder. Se faltou, cace os Steps em volta: 100 deles andam pela fábrica e voltam 2 a 3 minutos depois de cair.' },
			{ t: 'Chefe: Charleston 3', m: 5, boss: true, p: [[129, 143, 'Você chega', 'go', 'd'], [132, 148, 'Charleston 1', 'npc', 'l'], [129, 149, 'Chefe', 'boss', 'u']],
				d: 'Fale com Charleston 1. Depois de 70 segundos de conversa, Charleston 2 assume a robô de combate e a luta começa no centro da sala.',
				dica: 'Use a conversa para as bênçãos e fique perto do centro: as bombas nascem na beirada. Não há saída até o fim da luta.' },
			{ t: 'Depois da luta', m: 3, p: [[127, 148, 'Charleston 2', 'npc', 'u'], [130, 134, 'Saída do Core', 'go', 'r'], [141, 199, 'Laboratório', 'go', 'r'], [121, 215, 'Charleston 2', 'npc', 'l'], [116, 215, 'Dr. Ve', 'npc', 'u']],
				d: 'Em até 10 segundos aparece Charleston 2. Fale com ela, espere 1 minuto e meio e fale de novo: a saída abre. No laboratório, fale com Charleston 2, espere 66 segundos e fale duas vezes com o Dr. Ve.',
				dica: 'Qualquer um pode puxar essas conversas. A segunda com o Dr. Ve é a que mais se esquece, e sem ela Shalosh não deixa ninguém sair.' },
			{ t: 'Saia com Shalosh', m: 3, p: [[142, 203, 'Saída', 'go', 'r'], [77, 167, 'Shalosh', 'npc', 'u']],
				d: 'Cada um fala com Shalosh, escolhe "I want to go back." e "Go back.". Você ganha 3 Charleston Parts e volta a Verus. Lá, fale com Charleston: 1.500.000 de EXP de base e 500.000 de classe.',
				dica: 'Não saia de outro jeito: é Shalosh que entrega as peças e conclui a missão, uma pessoa de cada vez.' }
		],
		chefes: new Map([
			[3124, { papel: 'A robô de combate', fases: [], resumo: 'Charleston 2 no comando da máquina de guerra da fábrica. Enquanto ela estiver de pé, a sala não para de mandar robôs e bombas.', golpes: [
				['Onze bombas', 'A cada 30 segundos, 11 bombas nascem em volta da sala e explodem em 5 células. Cada uma fere pelo HP que tem, até 60 mil.', 'Lute no centro da sala, onde ela nasce. As bombas ficam na beirada, a pelo menos 6 células.', 2],
				['Lord of Vermilion', 'Conjura por 4 segundos e cobre a área em volta do alvo com raios.', 'Viu a conjuração, saia de baixo. Resistência a Wind ajuda.', 2],
				['Meteor Storm', 'Conjura por 4 segundos: 15 meteoros caem espalhados por uma área enorme.', 'Resistência a Fire. Não há canto da sala livre deles.', 2],
				['Napalm Vulcan', 'Cinco acertos de elemento Ghost em você e em quem está colado. Pode amaldiçoar.', 'Não fiquem juntos. Resistência a Ghost ajuda.', 1],
				['Robôs sem fim', 'Um Security Robot entra a cada 10 segundos.', 'Param quando ela cai. Mantenha o ataque nela e limpe só com golpes em área.', 1],
				['Cura quando parada', 'Sem ninguém para atacar, ela se cura a cada 3 segundos.', 'Não se esconda nem se afaste demais: sempre alguém à vista dela.', 1]] }]
		]),
		premios: [
			['Com Shalosh, na saída', [[6752, '3 para cada pessoa']]],
			['Com o Main Computer, uma vez por dia', [[6752, '1, depois dos 50 Steps']]]
		],
		troca: ['Para que servem as Charleston Parts', 'Em verus04, duas Mass Charleston: a de 69,108 troca 10 por uma peça de capa, sapato ou acessório; a de 71,106 encanta essas peças por 1 mais 100.000 zeny.', [6752, 20733, 22044, 2996, 20732, 22043, 2995]]
	},
	32: {   // npc/re/instances/RoomOfConsciousness.txt e quests/quests_16_1.txt
		frase: 'Volte ao dia em que roubaram o coração escondido sob Prontera.',
		historia: [
			'Embaixo do castelo de Prontera havia um segredo da família real: um pedaço do Ymir\'s Heart, selado na Room of Consciousness.',
			'Quando a verdade apareceu, ele já tinha sido roubado. O mago Nillem consegue abrir uma passagem para aquele dia, e a família Heine pede que você tente de novo.',
			'Lá dentro, Iris e Fenrir chegam ao coração junto com você. Bijou, a ajudante da Valkyrie Himelmez, chega logo depois com os mortos dela.'
		],
		antes: [
			['warn', 'Pegue antes a missão com Friedrich', 'Ele fica em prt_cas_q 21,83, na ala dos Heine. Sem ela, Nillem não abre a passagem.'],
			['info', 'Só entra uma pessoa', 'A passagem aceita apenas o líder do grupo. Crie um grupo, mesmo sozinho.']
		],
		mapas: [['1@mir', 'Do portão ao coração', 200, 46, 6, 110], ['1@mir', 'O salão do coração', 200, 70, 42, 66]],
		etapas: [
			{ t: 'Friedrich, Nillem e a passagem', m: 0, p: [[101, 10, 'Você chega aqui', 'go', 'l']],
				d: 'Fale com Friedrich e escolha "Yes.". Vá até Nillem, na biblioteca do passado, e escolha "Connect now.". A passagem Swaying Space aparece ao lado dele: clique nela e escolha "Enter.".',
				dica: 'Para chegar lá: fale com o Nillem da biblioteca de hoje (prt_lib 91,85), entre no portal que ele abre em 94,82 e escolha "I am ready!".' },
			{ t: 'Duas ondas de esqueletos', m: 0, p: [[103, 40, 'Fenrir', 'npc', 'r'], [100, 94, 'Iris', 'npc', 'u'], [83, 67, 'Esqueletos', 'mob', 'r'], [111, 67, 'Esqueletos', 'mob', 'l'], [91, 51, 'Esqueletos', 'mob', 'r'], [109, 47, 'Esqueletos', 'mob', 'l']],
				d: 'Suba até o coração e fale com Iris. Vêm 7 esqueletos espalhados pelo salão e, 4 segundos depois do último, mais 7 nos mesmos lugares.',
				dica: 'A conversa com Fenrir, no caminho, é opcional: passe direto. Todos os esqueletos precisam cair para a história seguir.' },
			{ t: 'Renovated Amdarais', m: 1, boss: true, p: [[103, 85, 'Iris', 'npc', 'r'], [101, 95, 'Amdarais', 'boss', 'u'], [103, 80, 'A', 'npc', 'l'], [94, 73, 'B', 'npc', 'r'], [112, 73, 'C', 'npc', 'l'], [103, 60, 'D', 'npc', 'd']],
				d: 'Fale com Iris de novo e o gigante aparece. Uns 9 segundos depois do primeiro golpe, Fenrir surge num dos quatro pontos. Leve o Amdarais até encostar nela: 10 segundos depois, ela tira de 700 mil a 1,3 milhão dele.',
				dica: 'Iris diz que o HP dele não cai, mas cai normalmente. Se o seu dano é alto, ignore Fenrir e bata.' },
			{ t: 'Bijou, a primeira luta', m: 1, boss: true, p: [[100, 90, 'Iris', 'npc', 'r'], [102, 95, 'Bijou', 'boss', 'u']],
				d: 'Fale com Iris e Bijou aparece. Esta luta é só para a história: em até 1 segundo depois do primeiro ferimento, ela some e a conversa continua.',
				dica: 'Se ela cair antes de sumir, essa derrota já conta para a missão. Mesmo assim, a segunda luta vem.' },
			{ t: 'Bijou, a luta de verdade', m: 1, boss: true, p: [[103, 90, 'Fenrir', 'npc', 'r'], [102, 95, 'Bijou', 'boss', 'u'], [103, 76, 'A', 'npc', 'l'], [94, 70, 'B', 'npc', 'r'], [112, 70, 'C', 'npc', 'l'], [103, 63, 'D', 'npc', 'd']],
				d: 'Fale com Fenrir e vá até o fim da conversa, a mais longa daqui. Bijou volta com a vida cheia. Fenrir ajuda igual: surge num dos quatro pontos, e você leva Bijou até ela.',
				dica: 'Fenrir muda de ponto a cada vez e leva uns 25 segundos para reaparecer. O golpe dela nunca dá o último dano: quem termina é você.' },
			{ t: 'Saia e fale com Friedrich', m: 1, p: [[100, 95, 'Iris', 'npc', 'u']],
				d: 'Fale com Iris. No fim da conversa, você volta para a biblioteca do passado. Leve a notícia a Friedrich: 10 Honor Tokens, 400.000 de EXP de base e 400.000 de classe.',
				dica: 'A espera até o outro dia só começa quando você entrega a Friedrich. Se caiu e voltou à cidade antes de vencer, pode tentar de novo no mesmo dia: Nillem abre outra passagem, do começo, uns 5 minutos depois.' }
		],
		chefes: new Map([
			[3448, { papel: 'O gigante refeito', fases: [], resumo: 'Tem 10 milhões de HP, mas você não luta sozinho: Fenrir tira de 700 mil a 1,3 milhão por vez se ele estiver encostado nela.', golpes: [
				['Soul Breaker', 'Golpe de longe num alvo só, a cada 5 segundos.', 'Distância não protege: vá com o HP cheio.', 1],
				['Vampire Gift', 'De vez em quando fere quem está perto e se cura com isso.', 'Quem não está batendo fica longe.', 1],
				['Dragon Fear', 'Raramente atordoa, cala, confunde ou faz sangrar todos em volta.', 'Imunidade a atordoamento.', 1]] }],
			[3450, { papel: 'A ajudante de Himelmez', fases: [20], resumo: 'Aparece duas vezes. Na primeira, some no primeiro ferimento. Na segunda é para valer, e quase todos os golpes dela são de gelo.', golpes: [
				['Wide Freeze', 'Depois de 1 segundo de conjuração, congela todos em 14 células.', 'Imunidade a Freeze. É a melhor preparação para esta luta.', 2],
				['Frost Nova', 'Conjura por 7 segundos e congela quem está a até 3 células.', 'Dê uns passos para trás assim que vir a barra.', 1],
				['Cold Bolt', 'Dez raios de gelo num alvo, depois de 7 segundos de conjuração.', 'Resistência a Water. Dá tempo de curar antes.', 1],
				['Dark Strike e Critical Wounds', 'Golpe de elemento Dark à distância, e uma ferida que reduz a cura que você recebe.', 'Mantenha a vida cheia em vez de esperar para curar tudo de uma vez.', 1],
				['Enhanced Amdarais', 'Parada, sem alvo, ela chama um Amdarais menor.', 'Ele tem 66.666 de HP e não deixa nada. Não se afaste dela e ele nem vem.', 1],
				['Fúria', 'Abaixo de 20% de HP, aumenta o próprio ataque.', 'Guarde seu golpe mais forte para passar rápido por aqui.', 2]] }]
		]),
		premios: [
			['Com Friedrich, uma vez por dia', [[6919, '10 por entrega']]]
		],
		troca: ['Para que servem os Honor Tokens', 'No castelo (prt_cas), Commissary Arner, em 165,255, tem a Prontera Badge por 300 e os Robes por 1.200. Sin, em 180,275, dá uma Mysterious Blue Box por 30.', [28356, 15146, 15147, 22901]]
	},
	33: {   // npc/re/instances/SkyFortress.txt
		frase: 'Suba à fortaleza que está despejando mortos-vivos em Prontera.',
		historia: [
			'Uma fortaleza paira sobre Prontera, e dela não para de cair gente morta que anda. Doyeon, cientista e professora de crianças, passou dias juntando magia para abrir um portal.',
			'Lá dentro, quem recebe as visitas é Stefan.J.E.Wolf, um golem gigante que fala com quatro vozes: Stefan, Jack, Earnest e Wolf. Todas obedecem a alguém chamado Bijou.',
			'Doyeon acredita que, sem o líder, os monstros param. Você persegue o golem até o alto da fortaleza.'
		],
		antes: [
			['warn', 'Os 3 dias só contam depois de falar com Doyeon', 'Ela só aceita o relato de um líder de grupo. Entrou como membro? Saia, crie o seu grupo e fale com ela; sem isso o portal não abre de novo para você.'],
			['info', 'Na primeira vez dá para repetir na hora', 'No relato, Doyeon empresta um Sky Fortress Ticket por 1 hora. Com ele, o líder escolhe "Show the -Dungeon Pass-." e entra outra vez sem esperar.']
		],
		mapas: [['1@sthb', 'O salão de entrada', 260, 42, 49, 38, 64], ['1@sthb', 'O 1º corredor', 260, 21, 27, 80, 64], ['1@sthc', 'As seis salas seladas', 160, -10, 0, 160, 0, 10], ['1@sthb', 'O 2º corredor', 260, 137, 27, 80, 64], ['1@sthd', 'A sala do Stefan', 200, 73, 64, 62]],
		etapas: [
			{ t: 'O golem no salão', m: 0, boss: true, p: [[54, 67, 'Você chega', 'go', 'd'], [64, 67, 'Stefan', 'boss', 'u']],
				d: 'O líder fala com Doyeon e escolhe "Yes" (na primeira vez, antes, "Enter the Sky Fortress."). Cada um clica no portal ao lado, "Step into the warp.". Uns 10 segundos depois, Stefan ataca. Tire 1 milhão do HP dele e ele se retira.',
				dica: 'Não precisa vencer: dos 20 milhões, 1 milhão basta. A fortaleza confere o HP dele a cada 3 segundos.' },
			{ t: 'Três ondas de zumbis', m: 0, p: [[48, 75, 'Zumbis', 'mob', 'u'], [48, 60, 'Zumbis', 'mob', 'd'], [56, 79, 'Key Keeper', 'boss', 'u'], [64, 67, 'Volte ao centro', 'npc', 'd'], [73, 71, 'Portal', 'go', 'u']],
				d: 'São 8 zumbis por onda, e todos precisam morrer. Na terceira vem também o Sky Fortress Key Keeper, que deixa uma Sky Fortress Key. Depois, chegue perto de Stefan e espere 9 segundos: o portal abre.',
				dica: 'Pegue a chave do chão antes de sair. É a única garantida, e não há como voltar a este salão.' },
			{ t: 'O 1º corredor', m: 1, p: [[73, 84, 'Você chega', 'go', 'd'], [34, 85, 'Porta 1', 'loot', 'r'], [83, 99, 'Porta 2', 'loot', 'u'], [24, 39, 'Porta 3', 'loot', 'd'], [93, 77, 'Portal', 'go', 'r']],
				d: 'O corredor dá voltas em volta do salão, de dentro para fora, até o portal do leste. Quatro trechos soltam de 9 a 12 inimigos cada, e cada um tem 20% de chance de trazer outro Key Keeper.',
				dica: 'Os inimigos não precisam morrer: dá para correr até o portal. Use as chaves nas portas 1, 2 e 3 antes de passar por ele, porque não há volta.' },
			{ t: 'As salas seladas (opcional)', m: 2, p: [[66, 137, 'Baú', 'loot', 'd'], [116, 137, 'Baú', 'loot', 'd'], [116, 55, 'Baú', 'loot', 'd'], [66, 55, 'Baú', 'loot', 'd'], [16, 132, 'Cursed Knight', 'boss', 'l'], [16, 54, 'Wind Ghost', 'boss', 'l']],
				d: 'Quem tem a chave escolhe "Activate the warp." e clica de novo para entrar. A porta fica aberta para todos, e a sala é sorteada. Em quatro, mate os 10 inimigos e o baú dourado aparece. Nas outras duas há um chefe preso.',
				dica: 'Só o líder abre os baús e solta os chefes. A saída fica na ponta por onde você entrou e devolve você à mesma porta.' },
			{ t: 'O 2º corredor', m: 3, p: [[210, 96, 'Você chega', 'go', 'r'], [207, 83, 'Stefan', 'npc', 'r'], [206, 79, 'Porta 4', 'loot', 'd'], [147, 87, 'Porta 5', 'loot', 'r'], [178, 51, 'Porta 6', 'loot', 'u'], [190, 54, 'Portal final', 'go', 'l']],
				d: 'Stefan fala por 11 segundos logo no começo e foge. Siga o corredor de fora para dentro até o portal final. São mais quatro trechos de inimigos e mais quatro chances de Key Keeper.',
				dica: 'Stefan precisa ver alguém aqui, ou não aparece na sala final. E gaste as chaves nas portas 4, 5 e 6: do portal final também não se volta.' },
			{ t: 'Chefe: Stefan.J.E.Wolf', m: 4, boss: true, p: [[103, 71, 'Você chega', 'go', 'd'], [103, 115, 'Stefan', 'boss', 'u'], [104, 96, 'Zumbis', 'mob', 'd']],
				d: 'Chegue perto dele e espere 18 segundos de conversa. Ele nasce com 20 milhões de HP e 10 zumbis; 30 segundos depois chegam 5 arqueiros. Abaixo de 14 milhões, vêm mais 3 zumbis a cada 10 segundos.',
				dica: 'Os ajudantes caem junto com ele. Bata até perto de 6 milhões e pare para guardar os seus golpes fortes: o que vem abaixo de 5 mata na hora.' },
			{ t: 'Os últimos 5 milhões', m: 4, boss: true, p: [[113, 123, 'Lugar seguro', 'loot', 'r'], [103, 115, 'Stefan', 'boss', 'd'], [96, 109, 'Explosão', 'mob', 'r'], [104, 88, 'Explosão', 'mob', 'd'], [94, 72, 'Explosão', 'mob', 'u']],
				d: 'A cada 6 segundos, de 3 a 12 pontos da sala mostram uma barra de 4 segundos e explodem. Quem estiver a até 6 células de um deles morre, com qualquer HP. O sorteio cobre quase a metade da sala.',
				dica: 'Tire os 5 milhões de uma vez. Se não der, fique no fundo do canto nordeste, encostado na parede, de 111,123 a 115,123: nenhuma explosão alcança essas 5 células.' },
			{ t: 'Saia e conte a Doyeon', m: 4, p: [[104, 96, 'Saída', 'go', 'd']],
				d: 'O portal de saída abre no centro da sala. Escolha "Go outside of the Sky Fortress." e fale com Doyeon. Cada pessoa precisa fazer isso como líder de um grupo, nem que seja só dela.',
				dica: 'A conversa com ela é que começa a contar os 3 dias. Na primeira vez, é também quando ela empresta o Sky Fortress Ticket.' }
		],
		chefes: new Map([
			[3478, { papel: 'O chaveiro', fases: [], resumo: 'Um vem sempre na terceira onda. Outros oito podem surgir nos corredores, com 20% de chance cada. Sempre deixa uma chave.', golpes: [
				['Uma chave, uma porta', 'Cada Sky Fortress Key abre uma das seis portas e é gasta.', 'Passe pelos corredores matando os grupos se quiser abrir mais salas.', 0],
				['Sonic Blow', 'Oito golpes seguidos em quem está ao lado, com chance de atordoar.', 'Tem pouco HP: derrube antes.', 1]] }],
			[3474, { papel: 'O cavaleiro do baú', fases: [], resumo: 'Fica numa das seis salas, com 10 Immortal Death Shadows. O líder abre o baú do fundo e, 6 segundos depois, ele nasce. O baú em si não dá nada.', golpes: [
				['Phantom Thrust', 'Puxa você para perto dele, de até 15 células.', 'Ficar longe não protege: esteja com HP cheio.', 1],
				['Ignition Break', 'Fogo em 5 células em volta, depois de 3 segundos. Quanto mais perto, mais dói.', 'Viu a barra, afaste-se. Proteção contra Fire ajuda.', 2]] }],
			[3475, { papel: 'O experimento', fases: [], resumo: 'Fica preso num tubo de ensaio em outra das seis salas, com 10 Immortal Death Shadows. O líder examina o tubo e, 6 segundos depois, ele sai.', golpes: [
				['Cloud Kill', 'Nuvem de veneno que cobre 3 células em volta do ponto e dura 16 segundos.', 'Saia da nuvem e leve a luta para outro lado.', 1],
				['Poison Buster', 'Golpe pesado que só funciona em quem está envenenado.', 'Imunidade a veneno anula o golpe. Sem ela, cure logo depois da nuvem.', 2]] }],
			[3473, { papel: 'O golem de quatro vozes', fases: [70, 25], resumo: 'No salão ele só testa você. Na sala final luta com 20 milhões de HP, e os últimos 5 milhões são a parte perigosa.', golpes: [
				['Explosões na sala', 'Abaixo de 5 milhões, vários pontos explodem a cada 6 segundos. Matam na hora quem está dentro ou entra no segundo seguinte.', 'Fique no fundo do canto nordeste, em 113,123, ou acabe com ele antes da primeira leva.', 2],
				['Reforços', 'Abaixo de 14 milhões, 3 zumbis a cada 10 segundos. Abaixo de 5, troca por 4 arqueiros no mesmo tempo.', 'Não vale parar por eles: somem quando Stefan cai.', 1],
				['Rastro de raios e de fogo', 'Deixa no chão, por onde anda, até 16 marcas que ferem por 12 segundos.', 'Não ande atrás dele. Faça ele vir até você.', 1],
				['Hallucination Walk', 'Uma vez na luta, por 20 segundos: esquiva muito mais e ignora metade das magias.', 'Espere passar antes de gastar os golpes fortes.', 1]] }]
		]),
		premios: [
			['Em cada baú dourado, para o líder', [[985, '32% de chance'], [984, '32% de chance'], [608, '20% de chance'], [607, '10% de chance'], [616, '5% de chance'], [12246, '1% de chance']]],
			['Com Doyeon, só na primeira vez', [[14505, 'emprestado por 1 hora']]]
		]
	},
	35: {   // npc/re/instances/HeartHunterWarBase.txt (instância "Heart Hunter War Base 2")
		frase: 'Um treino de invasão, com robôs de verdade e Ebel na última sala.',
		historia: [
			'A base dos Heart Hunters caiu. Atrás da área tomada havia um terreno enorme, inútil para mover tropas e perfeito para treinar.',
			'Julian montou ali um combate simulado: você faz o papel do invasor, e os soldados dele se vestem de Heart Hunter para defender.',
			'No fim espera Ebel, a garota capturada na invasão. Ela não lembra de nada, só do instinto de proteger a base, e Julian quer saber do que ela é capaz.'
		],
		antes: [
			['warn', 'Os robôs tiram 40% do seu HP', 'Cada um cobre 4 células para cada lado e não dá para destruir. Três seguidos matam, seja qual for o seu HP.'],
			['warn', 'Quem sai não volta', 'Morreu ou saiu, só na próxima vez.'],
			['info', 'Ninguém dá prêmio no fim', 'O que vale são os drops de Ebel e dos guardas.']
		],
		mapas: [['1@swat', 'Seção 1', 360, 4, 112, 126], ['1@swat', 'Seção 2', 360, 10, 226, 70], ['1@swat', 'O labirinto de robôs', 360, 20, 200, 160], ['1@swat', 'Sala de Ebel', 360, 90, 208, 102]],
		etapas: [
			{ t: 'Combine com Julian', m: 0, p: [[73, 118, 'Você chega', 'go', 'd']],
				d: 'O líder fala com Julian e escolhe "Let me do it.". Depois, cada um entra pelo Striker Unit Commander, um pouco acima, em ein_fild04 275,342.',
				dica: 'O Commander confere a etapa da história de cada um: quem ainda não terminou a invasão não entra na sua instância.' },
			{ t: 'Seção 1: 21 guardas', m: 0, p: [[53, 122, 'Julian', 'npc', 'u'], [38, 172, 'Guardas', 'mob'], [31, 211, 'Barreira', 'go', 'd']],
				d: 'O líder fala com Julian. "No, I\'ve been here before." começa em 9 segundos; a outra resposta leva 33. Suba o corredor e mate todos os guardas.',
				dica: 'A tela conta quantos faltam. Cada morte tem 5% de chance de trazer um Upgraded Heart Hunter, que também precisa cair.' },
			{ t: 'Cruze a primeira barreira', m: 0, p: [[31, 211, 'Desliga aqui', 'go', 'r'], [31, 220, 'Robôs', 'mob', 'l'], [31, 233, 'Julian', 'npc', 'u']],
				d: 'Espere a tela dizer "Section 1 taken". Aí chegue perto da barreira do norte: os três robôs desligam e a cerca cai. Do outro lado, Julian fala por 11 segundos.',
				dica: 'Antes desse aviso os robôs estão ligados. Não passe da linha y 215.' },
			{ t: 'Seção 2: 24 guardas', m: 1, p: [[31, 233, 'Julian', 'npc', 'd'], [42, 258, 'Guardas', 'mob', 'd'], [35, 272, 'Abertura', 'go', 'u'], [25, 270, 'Robô ligado', 'mob', 'd'], [47, 270, 'Robôs ligados', 'mob', 'l']],
				d: 'Agora 10% das mortes trazem um guarda melhorado. Com todos mortos, a cerca do norte abre no meio.',
				dica: 'Durante a luta, não passe de y 265: os robôs estão logo depois. No fim só os três do meio desligam, então cruze entre x 30 e x 40.' },
			{ t: 'Aperte o botão vermelho', m: 2, p: [[56, 283, 'Julian', 'npc', 'd'], [60, 286, 'Botão', 'npc', 'l'], [75, 315, '40 guardas', 'mob']],
				d: 'Qualquer um clica no SWT_8309 e escolhe "Push it". Quarenta guardas aparecem entre os robôs e um caminho sorteado se abre. Mate 20: a tela mostra a força em %, e em 20 o resto cai sozinho.',
				dica: 'Não precisa ouvir Julian até o fim. Até a linha y 295 os robôs não alcançam: mate dali os guardas que vierem ou que estiverem ao alcance.' },
			{ t: 'Atravesse o labirinto', m: 2, p: [[26, 300, 'Começo do caminho', 'go', 'd'], [122, 312, 'Fim do labirinto', 'go', 'u'], [164, 300, 'Julian', 'npc', 'u'], [169, 295, 'Portal', 'go', 'd']],
				d: 'Os robôs continuam ligados. O caminho seguro é onde faltam robôs: começa no canto sudoeste (26,300) e serpenteia até o lado leste. A faixa livre tem só 3 células de largura: ande pelo meio dela, com cliques curtos.',
				dica: 'São 6 desenhos possíveis, e num deles sobra um robô na saída. Chegue ali com o HP acima de 40%. Tomou um choque? Pare, cure e só então ande.' },
			{ t: 'Escolha onde lutar', m: 3, p: [[150, 263, 'Você chega: seguro', 'go', 'u'], [136, 258, 'Julian', 'npc', 'd'], [129, 258, 'Ebel', 'npc', 'r']],
				d: 'O líder fala com Julian e escolhe "I know. Let\'s start right now.": Ebel ataca em 16 segundos. A outra resposta leva 41.',
				dica: 'Doze robôs ligam junto com ela, e Julian está dentro da área de um. Use os 16 segundos para voltar ao ponto da chegada (150,263), que fica livre.' },
			{ t: 'Chefe: Heart Hunter Ebel', m: 3, boss: true, p: [[129, 258, 'Ebel', 'boss', 'u'], [150, 263, 'Lute aqui', 'go', 'u'], [138, 258, 'Robô', 'mob', 'd'], [146, 249, 'Robôs', 'mob', 'd'], [174, 256, 'Robôs', 'mob', 'u']],
				d: 'Ela vem até você. Lute em volta da chegada, entre x 148 e x 161, e não siga Ebel se ela se afastar: há robôs dos dois lados.',
				dica: 'Os robôs desligam 4 segundos depois que ela cai. Espere antes de pegar os itens.' },
			{ t: 'Saia por onde entrou', m: 3, p: [[151, 266, 'Saída', 'go', 'u']],
				d: 'Uns 50 segundos depois da luta, quando a conversa entre Julian e Ebel termina, o portal ao lado da chegada leva você de volta a Einbroch.',
				dica: 'O portal só funciona no fim da conversa. Não há ninguém com quem falar.' }
		],
		chefes: new Map([
			[3628, { papel: 'A prisioneira de Julian', fases: [60], resumo: 'Ela mesma não assusta. O perigo são os 12 robôs da sala, que ficam ligados até ela cair.', golpes: [
				['Os robôs da sala', 'Cada um tira 40% do HP máximo de quem pisa perto, a cada vez.', 'Fique perto da chegada (150,263) e deixe que ela venha.', 2],
				['Dark Breath', 'Abaixo de 60%, conjura por 3 segundos e tira metade do HP que você tiver.', 'Interrompa a luta para se curar logo depois. Sozinho ele não mata.', 1],
				['Sangramento e ferida', 'Pode fazer você sangrar e cortar a cura que recebe.', 'Leve cura para o sangramento.', 1],
				['Weapon Break', 'Pode quebrar a sua arma.', 'Arma que não quebra, ou uma reserva.', 1]] }]
		]),
		premios: []
	},
	37: {   // npc/re/instances/WernerLaboratoryCentralRoom.txt (instância "Werner Laboratory central room#2") e quests/quests_16_2.txt
		frase: 'A sala central criou outro monstro. De novo.',
		historia: [
			'Eisen Werner fugiu e deixou para trás o laboratório onde partia pessoas em cópias, com a força de um fragmento do coração de Ymir.',
			'O fragmento já foi recuperado, mas a sala central continua produzindo a mesma criatura todo dia: o Pet Child, misturado com um lobo e nada feliz com isso.',
			'Rookie, da Rebellion, acha tudo muito interessante e paga a quem limpar a bagunça.'
		],
		antes: [
			['warn', 'Só o líder enxerga o portão', 'Em grupo, passe a liderança para cada pessoa: ela fala com o Rookie da porta, escolhe "Enter now." e o portão aparece para ela.'],
			['info', 'Morreu? Dá para voltar', 'Fale de novo com o Rookie da porta e entre: o que já abriu continua aberto. Com a instância vazia por 5 minutos ela some, e o líder abre outra. A espera só começa quando você recebe o prêmio.']
		],
		mapas: [['1@slw', 'O corredor das amostras', 240, 134, 18, 106], ['1@slw', 'Salas dos dispositivos 1', 240, 142, 100, 96], ['1@slw', 'Salas dos dispositivos 2', 240, 12, 0, 120], ['1@slw', 'A sala central', 240, 18, 128, 76]],
		etapas: [
			{ t: 'Pegue a missão e abra o portão', m: 0, p: [[187, 24, 'Você chega', 'go', 'r']],
				d: 'Em que_swat 150,58, cada um fala com Rookie: "About the monster in the central room" e "I am the pet child hunter!". Em slabw01 236,91, o líder escolhe "Enter now." com o outro Rookie e entra pelo portão em 246,88.',
				dica: 'Outro Rookie, em ein_fild04 284,332, leva até que_swat com "Enter the military base.". Trocou de mapa? O portão some: fale de novo com o Rookie da porta.' },
			{ t: 'Suba o corredor', m: 0, p: [[188, 58, 'Guarda', 'mob', 'l'], [188, 93, 'Guardas', 'mob', 'l'], [189, 117, 'Guarda', 'mob', 'l']],
				d: 'Cada guarda parado no caminho chama outros quando você chega perto. São uns 15 até o fim do corredor.',
				dica: 'Estes não travam nada: dá para passar direto. O líder precisa ter pisado na entrada, ou os guardas não aparecem.' },
			{ t: 'Os guardas do oeste e do leste', m: 1, p: [[171, 167, 'Guarda oeste', 'mob', 'd'], [206, 167, 'Guardas leste', 'mob', 'd'], [155, 191, 'Dispositivo', 'npc', 'd'], [220, 191, 'Dispositivo', 'npc', 'd']],
				d: 'Estes dois grupos é que contam. Chegue perto de cada um e mate: 1 no oeste e 3 no leste. Cada lado limpo liga o dispositivo do seu canto.',
				dica: 'A tela avisa "Security device L-01" e "R-01 has been activated". Dá para dividir o grupo.' },
			{ t: 'O enigma das cores', m: 1, p: [[155, 191, 'Dispositivo', 'npc', 'd'], [220, 191, 'Dispositivo', 'npc', 'd'], [187, 170, 'Portal', 'go', 'd']],
				d: 'O líder clica nos dois. Cada um mostra um nome e repete ele em vermelho e em azul. Se for Purity, Eternity ou Dawn, escolha o azul (2ª opção). Qualquer outro nome: o vermelho (1ª).',
				dica: 'Errar um reinicia os dois. Com os dois certos, o portal abre no meio.' },
			{ t: 'Repita na segunda sala', m: 2, p: [[71, 32, 'Você chega', 'go', 'd'], [33, 52, '3 guardas', 'mob', 'd'], [111, 52, '3 guardas', 'mob', 'd'], [22, 61, 'Dispositivo', 'npc', 'u'], [122, 61, 'Dispositivo', 'npc', 'u'], [71, 77, 'Portal', 'go', 'u']],
				d: 'Mate os 3 guardas do oeste e os 3 do leste e resolva os dois dispositivos com a mesma regra: azul para Purity, Eternity e Dawn; vermelho para o resto.',
				dica: 'O grupo de 3 perto da chegada não é obrigatório. Os nomes são sorteados de novo a cada clique, então leia antes de escolher.' },
			{ t: 'A escolha na última porta', m: 3, p: [[54, 134, 'Você chega', 'go', 'd'], [54, 146, 'Porta', 'go', 'l']],
				d: 'O líder encosta na porta e escolhe "Proceed with the battle.". Os outros passam direto.',
				dica: 'A outra opção reprisa a conversa com Seyren. No fim dela, todos voltam para antes da porta, e aí dá para escolher a batalha.' },
			{ t: 'Chefe: Pet Child', m: 3, boss: true, p: [[55, 153, 'Você chega', 'go', 'r'], [55, 170, 'Pet Child', 'boss', 'u']],
				d: 'A luta começa quando o líder chega perto dele, no centro. São 15 segundos de conversa com o líder preso no lugar, e o Pet Child nasce ali mesmo.',
				dica: 'Faça as bênçãos antes de encostar. O resto do grupo pode se mexer durante a conversa.' },
			{ t: 'Saia e receba', m: 3, p: [[55, 150, 'Saída', 'go', 'r']],
				d: 'A saída abre ao sul da sala e deixa você ao lado do Rookie de que_swat 150,58. Fale com ele para receber os tokens.',
				dica: 'Da próxima vez, a primeira conversa só limpa a espera. Fale outra vez para pegar a missão nova.' }
		],
		chefes: new Map([
			[3621, { papel: 'A criatura misturada com lobo', fases: [50, 30], resumo: 'Fica mais difícil de derrubar no fim: rouba HP de quem está perto. Com dano alto, a luta é curta.', golpes: [
				['Vampire Gift', 'Abaixo de 50%, fere todos perto dele e se cura com isso, a cada 20 segundos.', 'Quem não está batendo fica longe.', 1],
				['Blood Drain', 'Abaixo de 30%, suga o HP do alvo a cada 10 segundos.', 'Continue batendo: a cura é menor que dano alto.', 1],
				['Darkness Breath', 'De vez em quando, 3 segundos de conjuração e um sopro escuro em linha.', 'Viu a barra, saia da frente. Resistência a Shadow ajuda.', 2],
				['Sangramento e perda de SP', 'Faz sangrar logo no começo e tira SP do alvo a cada 30 segundos.', 'Leve cura para o sangramento e poção de SP.', 1]] }]
		]),
		premios: [['Com Rookie, por cada vitória', [[25155, '3 para cada pessoa com a missão']]]],
		troca: ['Para que serve o Honor Token', 'Strasse, em rebel_in 74,67, troca por equipamento: Agenda Robe ou Consultation Robe por 1.000, Mercenary Ring A ou B por 1.500 e Republic Hat por 2.500. O Imperial Operator, em 99,51, vende peças da sua classe.', [25155, 15163, 15164, 28425, 28426, 19115]]
	},
	38: {   // npc/re/instances/InfiniteSpace.txt e merchants/InfiniteSpace_merchants.txt
		frase: 'Cinquenta andares, cinco chefes e uma hora no relógio.',
		historia: [
			'O farol de Paros desabou sem explicação e abriu um buraco cheio de ruínas antigas. Trabalhadores e guardas enviados pelo palácio sumiram lá embaixo.',
			'O lugar é tão fundo que o povo o chama de Infinite Space. Algumas pessoas entraram escondidas e voltaram ricas.',
			'Reckless Explorer quer a parte dela sem correr risco: ela guia vocês lá de cima, de um lugar seguro.'
		],
		antes: [
			['warn', 'Uma hora para 50 andares', 'Dá 1 minuto e 12 por andar, chefes e esperas incluídos, desde que a passagem é preparada. Não pare para juntar tudo.'],
			['warn', 'Saiu, não volta', 'Quem já entrou fica 3 horas sem passar pela entrada. Se morrer, espere ser ressuscitado.'],
			['info', 'Atalho até a entrada', 'O Ruins Black Trader (cmd_fild07 375,167) vende por 20.000 zeny um pergaminho que leva até lá.']
		],
		mapas: [['1@infi', 'Um andar', 400, 6, 0, 40, 0, 0], ['1@infi', 'As cinco colunas', 400], ['1@infi', '10º andar', 400, 6, 340, 48, 0, 0], ['1@infi', '20º andar', 400, 88, 340, 48, 0, 0], ['1@infi', '30º andar', 400, 160, 332, 68, 0, 0], ['1@infi', '40º andar', 400, 246, 332, 68, 0, 0], ['1@infi', '50º andar', 400, 332, 332, 68, 0, 0]],
		etapas: [
			{ t: 'Prepare a passagem', m: 0, p: [[30, 10, 'Você chega', 'go', 'r'], [42, 8, 'Reckless Explorer', 'npc', 'u'], [30, 31, 'Passagem', 'go', 'd']],
				d: 'Fale com Reckless Explorer e escolha "Prepare to enter Infinite Space". Qualquer um do grupo pode. Depois, cada um entra pela Temporary Entrance, ao lado dela (54,280).',
				dica: 'Na primeira vez ela desconfia de você: "I\'m an ordinary adventurer.", "What\'s the matter?" e "Yes.". Só depois disso aparece a opção de preparar.' },
			{ t: 'Escolha a dificuldade', m: 0, p: [[42, 8, 'Reckless Explorer', 'npc', 'u'], [30, 21, 'Primeiros inimigos', 'mob', 'l']],
				d: 'O líder fala com Reckless Explorer lá dentro: "I want to proceed normally" ou "I want to proceed with something difficult". A escolha vale para os 50 andares. Os inimigos vêm 6 segundos depois.',
				dica: 'O difícil dobra as pedras dos baús e pode dar arma Infinity. Em troca, 1 em cada 10 andares traz um chefe menor de 900 mil de HP, e os chefes chamam mais aliados.' },
			{ t: 'Como subir', m: 1, p: [[30, 20, '1 a 10', 'go', 'u'], [112, 20, '11 a 20', 'go', 'u'], [198, 20, '21 a 30', 'go', 'u'], [280, 20, '31 a 40', 'go', 'u'], [362, 20, '41 a 50', 'go', 'u']],
				d: 'Você chega pelo sul de cada sala e sai pelo norte. A passagem só abre 5 segundos depois que o último inimigo do andar cai. São de 9 a 31 por andar, 733 no total sem os chefes.',
				dica: 'Fique no meio da sala: eles nascem espalhados por ela. Um Shining Poring pode aparecer por 20 segundos e fugir: tem 15 de HP, 1 por acerto, e deixa várias Broken Magic Stones.' },
			{ t: '10º andar: Infinite Eddga', m: 2, boss: true, p: [[30, 349, 'Você chega', 'go', 'l'], [23, 375, 'Infinite Eddga', 'boss', 'd'], [30, 369, 'Baú', 'loot', 'l'], [30, 380, 'Passagem', 'go', 'l']],
				d: 'Só a morte do chefe conta: os Bigfoots em volta podem ficar vivos. Cinco segundos depois, o baú e a passagem aparecem juntos.',
				dica: 'Só o líder abre o baú, clicando nele, e as pedras caem no chão ao lado. Vale para os cinco baús: não deixe o líder passar direto.' },
			{ t: '20º andar: Infinite Osiris', m: 3, boss: true, p: [[112, 349, 'Você chega', 'go', 'l'], [114, 364, 'Infinite Osiris', 'boss', 'l'], [112, 369, 'Baú', 'loot', 'r'], [112, 380, 'Passagem', 'go', 'l']],
				d: 'Antes dele, os andares 11 a 19, com 158 inimigos. O 15º é o mais cheio dessa coluna, com 30.',
				dica: 'Osiris é Undead: Holy e Fire são os que mais ferem.' },
			{ t: '30º andar: Infinite Phreeoni', m: 4, boss: true, p: [[198, 341, 'Você chega', 'go', 'l'], [202, 385, 'Infinite Phreeoni', 'boss', 'l'], [194, 380, 'Baú', 'loot', 'r'], [194, 392, 'Passagem', 'go', 'r']],
				d: 'A coluna 21 a 29 é a mais comprida: 160 inimigos. Ele fica no fundo da sala, longe da chegada.',
				dica: 'Confira o relógio aqui: ainda faltam 20 andares. Com menos de 25 minutos restantes, corra.' },
			{ t: '40º andar: Infinite Orc Hero', m: 5, boss: true, p: [[280, 341, 'Você chega', 'go', 'l'], [269, 376, 'Infinite Orc Hero', 'boss', 'd'], [280, 380, 'Baú', 'loot', 'l'], [280, 392, 'Passagem', 'go', 'l']],
				d: 'São 143 inimigos do 31 ao 39, de 100 a 145 mil de HP cada. O 35º andar tem 28.',
				dica: 'Ele é Earth: Fire é o que mais fere.' },
			{ t: '50º andar: Infinite Tao Gunka', m: 6, boss: true, p: [[362, 341, 'Você chega', 'go', 'l'], [354, 376, 'Infinite Tao Gunka', 'boss', 'd'], [366, 380, 'Baú', 'loot', 'l'], [366, 392, 'Reckless Explorer', 'npc', 'd']],
				d: 'O 45º é o andar mais cheio, com 31. No fim, derrube Tao Gunka, espere o líder abrir o baú e cada um fala com Reckless Explorer para sair.',
				dica: 'Do 43º em diante aparecem Megaliths, que não andam e atacam de 9 células: procure por eles quando a passagem não abrir. A saída deixa você ao lado de quem troca as pedras.' }
		],
		chefes: new Map([
			[3426, { papel: '10º andar', fases: [50, 30], resumo: 'Vem com 5 Bigfoots. No difícil, depois de 10 segundos chama um grupo de aliados a cada 5, até 42 no total.', golpes: [
				['Fire Ball', 'Bolas de fogo no nível 43 em quem está longe.', 'Lute colado nele, ou com resistência a Fire.', 2],
				['Magnum Break', 'Explosão de fogo em volta dele, muitas vezes na luta.', 'Mesma resposta: resistência a Fire.', 1],
				['Cura parado', 'Abaixo de 50%, recupera HP quando não tem ninguém para atacar.', 'Não fuja com ele ferido.', 1]] }],
			[3427, { papel: '20º andar', fases: [30], resumo: 'Vem com 7 Ancient Mummies. No difícil, chama até 39 aliados se a luta demorar.', golpes: [
				['Meteor Assault', 'Golpe em volta dele, a cada 5 segundos.', 'Fique a 3 células ou mais, se a sua classe deixar.', 2],
				['Stone Curse', 'Petrifica o alvo.', 'Imunidade a pedra.', 1],
				['Fúria', 'Abaixo de 30%, bate mais forte e mais rápido.', 'Guarde o dano para o fim.', 2]] }],
			[3428, { papel: '30º andar', fases: [80, 50, 30, 20], resumo: 'Vem com 7 Sandmans. No difícil, chama até 36 aliados se a luta demorar.', golpes: [
				['Wide Petrify', 'Abaixo de 80%, petrifica todos em 14 células a cada 20 segundos.', 'Imunidade a pedra é obrigatória para o grupo não parar inteiro.', 2],
				['Hiding e cura', 'Abaixo de 20%, enterra-se e recupera HP.', 'Use golpe que acerta escondidos, ou termine antes.', 1],
				['Fúria', 'Abaixo de 30%, bate mais forte.', 'Emende o dano até o fim.', 1]] }],
			[3429, { papel: '40º andar', fases: [50, 30], resumo: 'Vem com 6 High Orcs. No difícil, chama até 32 aliados se a luta demorar.', golpes: [
				['Spiral Pierce', 'Lança pesada, com 1 segundo de conjuração.', 'Entre com HP cheio.', 2],
				['Thunder Storm', 'Raios em área no nível 20.', 'Resistência a Wind.', 1],
				['Armor Break', 'Quebra a armadura, de perto ou perseguindo.', 'Armadura que não quebra ou Full Chemical Protection.', 1],
				['Auto Guard', 'Bloqueia parte dos golpes físicos por um bom tempo.', 'Magia passa direto.', 1]] }],
			[3430, { papel: '50º andar', fases: [30], resumo: 'Vem com 6 Megaliths, que atacam de 9 células. No difícil, chama até 28 aliados se a luta demorar.', golpes: [
				['Combo e golpe certeiro', 'Onze golpes seguidos, e ataques que não erram, mesmo perseguindo você.', 'Esquiva não basta: confie em HP e redução de dano.', 2],
				['Armor Break', 'Quebra a armadura de quem apanha.', 'Armadura que não quebra ou Full Chemical Protection.', 1],
				['Mental Breaker', 'Tira o seu SP a cada acerto.', 'Leve poção de SP.', 1],
				['Stun Attack', 'Atordoa o alvo.', 'Imunidade a atordoamento.', 1]] }]
		]),
		premios: [
			['Em cada um dos cinco baús', [[6905, 'de 3 a 10 no comum, de 6 a 22 no difícil']]],
			['Só no difícil, chance em cada baú', [[28703, '1%'], [1938, '1%'], [1994, '1%'], [2024, '1%'], [13126, '1%'], [13323, '1%'], [16038, '1%'], [18128, '1%'], [21014, '1%'], [28105, '1%']]]
		],
		troca: ['Para que serve a Broken Magic Stone', 'Ao lado da saída, a Artifact Appraiser (cmd_fild07 57,275) vende por 50 cada arma Infinity e cada peça Rift. A Artifact Enhancer (60,275) encanta essas peças por 20 a vez, até dois encantos.', [6905, 28703, 15141, 20779]]
	},
	42: {   // npc/re/instances/OsOccupation.txt (parte diária) e quests/quests_17_1.txt
		frase: 'Seis setores de mutantes e um velho amigo da Est no fim.',
		historia: [
			'Nos túneis de OS, a Regenschirm fez experiências com gente e deixou mutantes para trás. A Rebellion tomou o lugar numa operação comandada por Est.',
			'Entre os mutantes estava Miguel, o homem que ensinou Est a lutar. Ele morreu ali, depois de pedir que ela descobrisse o que fizeram com ele.',
			'Os mutantes voltaram a aparecer. A chefia não aprova destruir a fonte, então resta varrer tudo de novo, todo dia.'
		],
		antes: [['warn', 'Entrou, não volta mais', 'A espera começa quando você entra, e o Operation Officer não deixa entrar de novo. Morrer e ir para o ponto salvo encerra a sua vez.'], ['info', 'O Operation Officer só aparece de perto', 'Ande até sp_cor 162,56 e ele surge.']],
		mapas: [['1@os_a', 'Setores 1 e 2', 400, 244, 18, 104], ['1@os_a', 'Setores 3 e 4', 400, 184, 58, 84], ['1@os_a', 'Setores 5 e 6', 400, 184, 118, 84], ['1@os_a', 'O caminho todo', 400, 182, 16, 188]],
		etapas: [
			{ t: 'Prepare a busca em Cor', m: 3, p: [[335, 34, 'Você chega aqui', 'go', 'r'], [280, 95, '1', 'mob', 'u'], [257, 72, '2', 'mob', 'd'], [205, 80, '3', 'mob', 'd'], [214, 130, '4', 'mob', 'l'], [250, 157, '5', 'mob', 'u'], [210, 187, '6 e Miguel', 'boss', 'u']],
				d: 'O líder fala com o Operation Officer e escolhe "Prepare 2nd OS Search.". Depois, cada um fala com ele e escolhe "Enter". Os monstros só aparecem quando o líder chega.',
				dica: 'Ele exige um grupo, mesmo de uma pessoa só. São seis setores, sempre na ordem deste mapa, e o chefe vem depois do sexto.' },
			{ t: 'Setores 1 e 2 juntos', m: 0, p: [[335, 34, 'Você chega', 'go', 'd'], [334, 66, '1 sozinho', 'mob', 'u'], [286, 95, 'Setor 1', 'mob', 'u'], [265, 92, 'Setor 1', 'mob', 'u'], [257, 72, 'Setor 2', 'mob', 'd'], [253, 107, 'Veneno', 'npc', 'l']],
				d: 'São 9 mutantes no corredor e 7 na sala ao lado, que aparecem ao mesmo tempo. A tela só dá o setor por limpo quando os 16 caem.',
				dica: 'Um deles fica sozinho em 334,66, no começo: não passe reto. Não vá pelo norte em 253,107: o veneno invisível de lá só some depois do setor 4.' },
			{ t: 'Setor 3', m: 1, p: [[239, 66, 'Do setor 2', 'go', 'd'], [205, 80, '14 mutantes', 'mob', 'r']],
				d: 'Do setor 2, siga para oeste. São 14 mutantes na sala.',
				dica: 'A contagem é conferida a cada 10 segundos. Matou todos e nada aconteceu? Espere a tela dizer "Sector 3 secured." e siga para o próximo.' },
			{ t: 'Setor 4', m: 1, p: [[198, 104, 'Suba aqui', 'go', 'r'], [214, 130, '15 mutantes', 'mob', 'u']],
				d: 'Suba pelo corredor do oeste. São 15 mutantes. Quando caem, o veneno do corredor em 253,107 também some.',
				dica: 'Os Bellares largam minas no chão em volta deles. Ataque de longe ou limpe todos de uma vez.' },
			{ t: 'Setor 5', m: 2, p: [[238, 122, 'Do setor 4', 'go', 'l'], [250, 157, '14 mutantes', 'mob', 'u']],
				d: 'Contorne pelo leste e suba. São 14 mutantes em volta de 250,157.',
				dica: 'Quem ficar para trás no setor 1 agora chega aqui direto, subindo por 253,107.' },
			{ t: 'Setor 6', m: 2, p: [[231, 162, 'Do setor 5', 'go', 'l'], [226, 188, 'Leste', 'mob', 'u'], [212, 185, '22 mutantes', 'mob', 'd'], [199, 187, 'Oeste', 'mob', 'u'], [200, 170, '1 sozinho', 'mob', 'd']],
				d: 'O maior: 22 mutantes espalhados pela sala inteira, de 197 a 229.',
				dica: 'Um deles fica separado, em 200,170. Se a contagem parar em 1, é ele.' },
			{ t: 'Chefe: CP7 Miguel', m: 2, boss: true, p: [[205, 188, 'Miguel', 'boss', 'd'], [187, 195, 'Oficial, depois', 'npc', 'u']],
				d: 'Aparece na mesma sala, 9 segundos depois que o setor 6 é dado por limpo.',
				dica: 'Não saia da sala do setor 6: ele nasce no meio dela.' },
			{ t: 'Prêmio e saída', m: 2, p: [[187, 195, 'Operation Officer', 'npc', 'd']],
				d: 'Quando Miguel cai, o Operation Officer aparece a noroeste. Cada um fala com ele duas vezes: a primeira dá o prêmio, a segunda traz a opção "Go Out".',
				dica: 'Não saia antes de falar com ele: a entrada já gastou a sua vez do dia.' }
		],
		chefes: new Map([
			[20346, { papel: 'O antigo soldado', fases: [70, 30], resumo: 'É Wind 4: use Earth. Com 8,6 milhões de HP, cai rápido para quem bate forte.', golpes: [
				['Ignition Break', 'Conjura por 2 segundos e explode em 4 células em volta.', 'Afaste-se 5 células quando a barra aparecer.', 2],
				['Bombas', 'Quando persegue alguém, joga fogo no chão a cada 2 segundos.', 'Não corra em linha: saia de cima do fogo e lute parado.', 1],
				['Bueiros', 'Abaixo de 70%, quatro bueiros abrem em cruz, a 7 células dele. Abaixo de 30%, são oito. Mudam de lugar quando ele anda.', 'Quase não ferem e não morrem fácil: ignore e bata nele.', 1]] }]
		]),
		premios: [
			['Do Operation Officer, com EXP', [[25669, '5 para cada pessoa'], [25723, '1 para cada pessoa']]]
		],
		troca: COR_TROCA
	},
	43: {   // npc/re/instances/CorOperation.txt (parte diária) e quests/quests_17_1.txt
		frase: 'As máquinas do cientista preso acordam todo dia. Gaste as baterias delas.',
		historia: [
			'Elyumina pesquisava para a Illusion, um grupo de antigos membros da Regenschirm, e chama as máquinas de filhas. Você derrubou a EL1-A17T e Elena Volkova prendeu o cientista.',
			'As outras ficaram escondidas, dormindo. Elas aprenderam com a sua luta e já não obedecem nem ao criador.',
			'O único jeito é gastar as baterias até pararem. Elyumina vai junto, para anotar tudo, enquanto a Rebellion insiste em chamar o preso de Mina.'
		],
		antes: [['warn', 'O líder entra primeiro', 'Ninguém fala com Elena Volkova antes de o líder estar lá dentro. Se falar, ela começa a missão da história e as caixas não funcionam.'], ['warn', 'Entrou, não volta mais', 'A espera começa quando você entra. Morrer e ir para o ponto salvo encerra a sua vez.']],
		mapas: [['1@cor', 'Cor inteira', 320, 124, 64, 186, 0, 10], ['1@cor', 'As caixas do sul', 320, 114, 62, 72, 0, 10], ['1@cor', 'As caixas do leste', 320, 156, 156, 94, 0, 10], ['1@cor', 'A praça do chefe', 320, 96, 188, 70, 0, 10]],
		etapas: [
			{ t: 'Entre e ouça o plano', m: 0, p: [[176, 169, 'Você chega aqui', 'go', 'r'], [180, 169, 'Elena Volkova', 'npc', 'u'], [160, 119, 'Caixa 1', 'loot'], [140, 79, 'Caixa 2', 'loot', 'd'], [220, 170, 'Caixa 3', 'loot'], [222, 236, 'Caixa 4', 'loot', 'u'], [172, 223, 'Elyumina', 'npc', 'u']],
				d: 'Em Cor, o líder fala com a Rebellion (sp_cor 113,130) e escolhe "Ready". Depois, cada um escolhe "Enter", o líder primeiro. Lá dentro, uma pessoa ouve Elena até o fim e as 4 caixas aparecem.',
				dica: 'Na ordem 1 a 4 deste mapa você anda menos e termina perto da saída. Em grupo, dividam: cada caixa pode ser aberta por qualquer um.' },
			{ t: 'As caixas do sul', m: 1, p: [[160, 119, 'Caixa 1: bateria', 'loot', 'u'], [140, 79, 'Caixa 2: veneno', 'loot', 'd'], [163, 115, 'Energia', 'npc', 'l']],
				d: 'Clique na caixa e mate os 12 inimigos que saem dela. Um segundo depois surge a armadilha, em cima da caixa: bateria na primeira, veneno na segunda.',
				dica: 'As armadilhas disparam quando alguém passa a até 3 células. Clicou? Ande 4 células ou mais e deixe os inimigos virem.' },
			{ t: 'As caixas do leste', m: 2, p: [[220, 170, 'Caixa 3: veneno', 'loot', 'd'], [222, 236, 'Caixa 4: bateria', 'loot', 'u'], [225, 232, 'Energia', 'npc', 'd']],
				d: 'Mais 12 inimigos na caixa de veneno e 13 na de bateria. A caixa está pronta quando todos os inimigos dela caem.',
				dica: 'Pisou na bateria? Ela explode em 5 segundos, tira 10 mil de HP em 5 células e, 2 segundos depois, deixa uma energia. Clique nela: +20 em todos os atributos por 30 segundos.' },
			{ t: 'Fale com Elyumina no quartel', m: 2, p: [[172, 223, 'Elyumina', 'npc', 'u'], [161, 221, 'Portal', 'go', 'd']],
				d: 'Com as 4 caixas prontas, Elyumina aparece em 172,223. Uma pessoa fala com ele e escolhe "Go in.". O portal abre a oeste, e cada um passa por ele.',
				dica: 'O chefe nasce quando o primeiro passa. A praça é cercada e só dá para sair depois da vitória: faça as bênçãos antes.' },
			{ t: 'Chefe: EL1-A17T', m: 3, boss: true, p: [[151, 220, 'Você chega', 'go', 'u'], [137, 221, 'EL1-A17T', 'boss', 'u'], [137, 220, 'Energia', 'npc', 'd'], [138, 206, 'Armadilha', 'mob'], [138, 235, 'Armadilha', 'mob'], [108, 221, 'Armadilha', 'mob', 'u']],
				d: 'Fica no meio da praça. No começo e a cada 30 segundos, Elyumina avisa e uma armadilha aparece num de 11 pontos: veneno ou bateria.',
				dica: 'Ninguém é obrigado a pisar nas armadilhas. Se não pisar, elas não fazem nada.' },
			{ t: 'Receba de Elena e saia', m: 3, p: [[138, 221, 'Elena Volkova', 'npc', 'u']],
				d: 'Elena aparece onde a máquina caiu. Cada um fala com ela e escolhe "Go back.": o prêmio vem na mesma hora em que ela leva você para Cor.',
				dica: 'Só "Go back." entrega o prêmio. Se escolher "Stay for a moment.", fale com ela de novo antes de sair.' }
		],
		chefes: new Map([
			[20340, { papel: 'A filha preferida de Elyumina', fases: [], resumo: 'É Neutral 3: não tem elemento fraco, use o seu golpe mais forte.', golpes: [
				['Land Protector', 'Ao levar magia de chão, cobre a área e apaga as magias de chão, por mais de 4 minutos.', 'Use golpe direto, ou espere ela mudar de lugar.', 1],
				['Baterias', 'Quem pisa numa bateria tem 5 segundos até ela explodir. Dois segundos depois, a energia surge no centro (137,220) e dura 5 segundos.', 'Pise, corra 6 células e volte ao centro: só o primeiro que clicar ganha +20 em todos os atributos.', 0],
				['Venenos', 'Quem pisa abre uma névoa invisível que fica ali até o fim da luta.', 'Não pise. Se pisou, leve a máquina para outro canto.', 1],
				['Sonic Blow e Critical Slash', 'Golpes de perto que ela repete com frequência, mais fortes quando ela reforça o próprio ataque.', 'Lute de longe, ou mantenha a cura.', 1]] }]
		]),
		premios: [
			['Da Elena Volkova, ao sair', [[25669, '5 para cada pessoa'], [25723, '1 para cada pessoa']]]
		],
		troca: COR_TROCA
	},
	44: {   // npc/re/instances/EddaHalfMoonInTheDaylight.txt e merchants/enchan_edda_half_moon.txt
		frase: 'Entre sozinho no sonho da Pope e traga ela de volta.',
		historia: [
			'A Pope de Arunafeltz dorme cada vez mais e acorda triste. Uma vez, acordou perguntando pelo irmão gêmeo, Luwmin, que está preso no gelo no fundo da Ice Cave.',
			'A High Priestess Niren acha que alguém a segura lá dentro. Um aparelho do templo abre o caminho dos sonhos, e ela pede que você entre em segredo.',
			'No sonho, a Pope quer ser só uma criança. Os guardas, os devotos e os sacerdotes não deixam, e o lugar para onde ela foge tem outro dono.'
		],
		antes: [
			['warn', 'Só o líder do grupo entra', 'Crie um grupo, mesmo sozinho. Os outros membros não passam pelo portal.'],
			['warn', 'Saiu ou morreu, acabou o dia', 'A espera começa quando você entra, e o portal não aceita uma segunda visita.']
		],
		mapas: [['1@pop1', 'Os quartos', 160, 31, 71, 88], ['1@pop1', 'O salão', 160, 57, 49, 86], ['1@pop1', 'A saída do templo', 160, 69, 3, 62], ['1@pop2', 'A cidade, ao norte', 300, 6, 130, 146, 0, 70], ['1@pop2', 'A cidade, ao sul', 300, 23, 16, 120, 0, 70], ['1@pop3', 'O jardim secreto', 116, 28, 32, 56]],
		etapas: [
			{ t: 'Fale com Niren e entre no sonho', m: 0, p: [[47, 133, 'Você chega', 'go', 'd']],
				d: 'Na primeira vez, Niren conta a história e você fala com ela de novo. Escolha "I will enter the Pope\'s dreams." e depois, no portal Dream (rachel 176,145), "Let me enter your dreams.".',
				dica: 'Voltou em outro dia? A primeira conversa só limpa a espera antiga. Fale outra vez para receber a opção de entrar.' },
			{ t: 'Os quartos da Pope', m: 0, p: [[50, 137, 'Pope', 'npc', 'u'], [63, 139, 'Portal', 'go', 'd'], [92, 143, 'Você chega', 'go', 'r'], [100, 142, 'Pope', 'npc', 'u'], [100, 134, 'Portal', 'go', 'l']],
				d: 'Fale com a Pope e passe pelo portal ao lado. No quarto seguinte, basta chegar perto dela: ela desaparece e o portal do sul abre.',
				dica: 'Nada ataca aqui. É o melhor momento para as bênçãos, porque o salão começa logo depois.' },
			{ t: 'O salão dos devotos', m: 1, boss: true, p: [[99, 111, 'Você chega', 'go', 'u'], [100, 98, 'Pope', 'npc', 'l'], [100, 84, '11 guardas', 'mob', 'd'], [75, 95, '8 devotos', 'mob'], [122, 90, '7 devotos', 'mob'], [99, 68, 'Portal', 'go', 'd']],
				d: 'Fale com a Pope. É uma conversa comprida, e no fim você fica preso uns 20 segundos. Mate os 11 guardas, os 15 devotos dos dois lados e o Furious High Priest, que surge no centro. Depois fale de novo com a Pope (101,91) e desça.',
				dica: 'A onda seguinte só vem quando a anterior acaba. Se faltar alguém, procure nas pontas leste e oeste do salão.' },
			{ t: 'Luwmin espera na saída', m: 2, p: [[99, 54, 'Você chega', 'go', 'u'], [100, 16, 'Pope e Luwmin', 'npc'], [100, 8, 'Portal', 'go', 'd']],
				d: 'Desça o corredor e fale com a Pope. Luwmin troca a roupa dela e os dois saem. O portal do fim abre uns 8 segundos depois da conversa.',
				dica: 'Não há luta aqui. Durante a cena você não anda.' },
			{ t: 'A casa de Zhed e a fuga', m: 3, p: [[124, 218, 'Você chega', 'go', 'r'], [117, 221, 'Pope', 'npc', 'u'], [63, 237, 'Pope e 9 guardas', 'npc', 'u'], [66, 206, '12 guardas', 'mob', 'l'], [66, 156, '15 guardas', 'mob', 'l'], [69, 158, 'Pope', 'npc', 'u'], [66, 134, 'Portal', 'go', 'd']],
				d: 'Fale com a Pope duas vezes: na chegada e, depois da cena, na casa a oeste. Mate os 9 guardas e desça: há 12 no meio do caminho e 15 mais ao sul. No fim, fale com ela de novo e o portal abre.',
				dica: 'Cada bloqueio só vira inimigo quando você encosta nos guardas parados, e a conversa deles leva 3 segundos.' },
			{ t: 'O passeio com os amigos', m: 4, p: [[66, 125, 'Você chega', 'go', 'l'], [56, 116, '1', 'npc'], [48, 86, '2', 'npc'], [89, 44, '3', 'npc'], [136, 47, '4', 'npc'], [124, 81, '5', 'npc']],
				d: 'Siga a Pope pela cidade e clique nela nos cinco pontos, na ordem. No 2, no 3 e no 4 você só assiste, parado: 48, 39 e 31 segundos.',
				dica: 'Não há como pular as cenas. A do ponto 5 é a mais longa e termina em luta: chegue com vida cheia.' },
			{ t: 'A cidade se volta contra ela', m: 4, p: [[124, 81, '1: 19 inimigos', 'mob', 'd'], [119, 123, '2: 17 inimigos', 'mob', 'u'], [48, 126, '3: 13 inimigos', 'mob', 'u']],
				d: 'Mate 9 guardas e, logo depois, mais 6 com 4 cães. A Pope aparece ao norte e, em seguida, a oeste: chegue perto dela em cada lugar para a próxima leva nascer.',
				dica: 'Os inimigos só aparecem quando você se aproxima. Está tudo vazio? Vá até a Pope do próximo ponto.' },
			{ t: 'Chefe: Furious High Priest', m: 4, boss: true, p: [[57, 83, 'High Priest', 'boss', 'd'], [129, 38, 'Pope', 'npc', 'u'], [130, 22, 'Portal', 'go', 'r']],
				d: 'Chegue perto da Pope no oeste e ele nasce ali mesmo. Depois da vitória, espere uns 7 segundos, vá até a Pope no canto sudeste, ouça 10 segundos de conversa e desça ao portal.',
				dica: 'Se a tela disser que algo caiu, há uma boneca brilhando em 43,81. Não precisa buscar: a do jardim aparece com certeza para quem não tem.' },
			{ t: 'Chefe: Enraged Luwmin', m: 5, boss: true, p: [[46, 62, 'Você chega', 'go', 'd'], [45, 66, 'Pope', 'npc', 'u'], [55, 61, 'Luwmin e boneca', 'boss', 'l']],
				d: 'Fale com a Pope e Luwmin nasce no centro, com 825 mil de HP. Ataque só ele: quando cai, os Frozen Hearts caem junto. Depois passe perto do brilho em 55,61 para pegar a Old Doll.',
				dica: 'A Old Doll vale 2 Fragments of Dreams e EXP no fim. Se você já tem uma, nenhuma outra aparece.' },
			{ t: 'Chefe: Vision of Ktullanux', m: 5, boss: true, p: [[54, 69, 'Ktullanux', 'boss', 'u']],
				d: 'Clique em Ktullanux e ouça a conversa. A luta começa quando ela termina, no mesmo lugar, com 11 Frozen Hearts espalhados pelo jardim.',
				dica: 'Os Frozen Hearts não contam para a vitória. Vá direto nele.' },
			{ t: 'Acorde a Pope e volte a Niren', m: 5, p: [[57, 68, 'Pope', 'npc', 'u'], [79, 67, 'Saída', 'go', 'd']],
				d: 'Fale com a Pope até o fim da conversa, com a Old Doll na mochila. A saída abre a leste e leva a Rachel, ao lado de Niren. Fale com ela para receber a EXP.',
				dica: 'O prêmio da boneca sai nessa conversa, uma vez só. Pegue a Old Doll do chão antes de falar com a Pope.' }
		],
		chefes: new Map([
			[3524, { papel: 'O irmão preso no gelo', fases: [70], resumo: 'Chama Frozen Hearts sem parar, e eles somem quando ele cai. Bata só nele.', golpes: [
				['Dragon Fear', 'Abaixo de 70%, atordoa, cala, confunde ou faz sangrar todos em volta. Repete a cada 30 segundos.', 'Imunidade a atordoamento.', 1],
				['Frost Diver e Ice Wall', 'Congela quem está longe e levanta paredes de gelo.', 'Fique perto dele e use imunidade a congelamento.', 1]] }],
			[3526, { papel: 'O dono do sonho', fases: [80, 30], resumo: 'Só aparece para quem entra com nível 130 ou mais. Quase tudo o que ele faz congela.', golpes: [
				['Storm Gust', 'Nevasca em volta de você, com 1 segundo de conjuração. Pode repetir a cada 20 segundos.', 'Use proteção contra congelamento, ou saia da área assim que ela começar.', 1],
				['Frost Nova e Frost Diver', 'Congela quem está a até 3 células, ou um alvo de longe.', 'A mesma proteção contra congelamento resolve os dois.', 1],
				['Wide Freeze', 'Abaixo de 80%, congela por até 27 segundos quem está a até 2 células, a cada 20 segundos.', 'Sem proteção, lute de longe a partir daqui.', 1],
				['Ice Titans', 'Chama ajudantes e repõe sempre que sobram poucos em volta.', 'Têm só 15 mil de HP: golpe em área limpa enquanto você bate nele.', 1],
				['Fúria', 'Abaixo de 30%, sobe o ataque e a agilidade a cada 30 segundos.', 'Termine a luta de uma vez.', 1]] }]
		]),
		premios: [
			['Dos três que caem antes do Ktullanux', [[25088, '1 de cada High Priest e 1 de Luwmin'], [28387, '1% em cada High Priest'], [23027, '1% com Luwmin']]],
			['Da Pope, em troca da Old Doll', [[25088, '2, com 350 mil de EXP e de Job EXP']]]
		],
		troca: ['Para que serve o Fragment of Dreams', 'O Temple Item Manager (rachel 177,139) encanta a Bishop Necklace equipada por 100, na A Class. É um encanto por colar: escolha bem. O Frozen Dream, que Ktullanux pode deixar, tem de 15 a 20 fragmentos.', [25088, 28387, 23063]]
	},
	45: {   // npc/re/instances/WeekendDungeon.txt
		frase: 'Uma hora de caça livre na caverna de Payon, só aos sábados e domingos.',
		historia: [
			'Marry Jae cuida dos dias de fim de semana. Para quem ficou sem companhia no sábado, ela arrumou um pedaço da caverna de Payon só para treinar.',
			'Você diz a sua força e ela enche os corredores de Zombies, Skeletons e Familiars na medida. Ela esconde uns baús também, e deseja boa sorte.'
		],
		antes: [['info', 'Dá para sair e voltar', 'Durante 1 hora a partir da primeira entrada, Marry Jae deixa entrar de novo. Depois, só quando a espera acabar.']],
		mapas: [['1@md_pay', 'A entrada', 300, 200, 12, 80], ['1@md_pay', 'A caverna toda', 300]],
		etapas: [
			{ t: 'Entre com Marry Jae', m: 0, p: [[240, 29, 'Você chega', 'go', 'd']],
				d: 'Forme um grupo, mesmo que sozinho. O líder escolhe "Prepare Memorial Dungeon", fala com ela de novo e todos entram com "Enter Weekend Dungeon".',
				dica: 'Se a espera do dia anterior acabou, a primeira conversa só limpa o registro. Fale outra vez.' },
			{ t: 'Escolha a dificuldade', m: 0, p: [[239, 30, 'Marry Jae', 'npc', 'l']],
				d: 'Lá dentro, só o líder fala com ela. As opções vão de "Lv60 ~ 79" até "Lv160 ~ ". Em 2 segundos e meio, ela some e a caverna se enche.',
				dica: 'Escolha a faixa mais alta, que tem os monstros mais fortes. A escolha é uma só por visita. Dá para escolher faixa abaixo do seu nível, nunca acima.' },
			{ t: 'Cace pela caverna', m: 1, p: [[255, 60, 'Comece aqui', 'mob', 'l'], [255, 170, 'Leste', 'mob', 'r'], [165, 205, 'Centro', 'mob', 'u'], [170, 70, 'Sul', 'mob', 'd'], [50, 60, 'Sudoeste', 'mob', 'd'], [60, 180, 'Oeste', 'mob', 'l']],
				d: 'São 95 monstros: 37 Familiars, 31 Zombies e 27 Skeletons. Cada um que cai volta em 10 segundos, em qualquer lugar da caverna. Não há chefe nem fim: é caçar até o tempo acabar.',
				dica: 'Dê voltas em vez de ficar parado, porque eles voltam em lugares sorteados. Monstro capturado como pet não conta.' },
			{ t: 'Corra para os baús', m: 1, p: [[99, 172, '1', 'loot', 'u'], [235, 60, '2', 'loot', 'l'], [53, 267, '3', 'loot', 'l'], [238, 252, '4', 'loot', 'u']],
				d: 'Cada morte tem 1 chance em 100 de fazer surgir um baú, com aviso na tela. Ele fica 3 minutos num destes quatro lugares e larga 3 elixires no chão.',
				dica: 'O primeiro lugar é sorteado; depois a ordem é sempre 1, 2, 3, 4 e volta ao 1. Achou um? Você já sabe onde sai o próximo.' },
			{ t: 'Embale os elixires e saia', m: 1, p: [[240, 29, 'Entrada', 'go', 'd']],
				d: 'A caverna não tem portal de saída: use Butterfly Wing ou espere a hora acabar. Lá fora, o Gift Supplies Clerk (pay_arche 44,121) embala 5 elixires iguais numa caixa por 60.000 zeny.',
				dica: 'O elixir solto não pode ser trocado, mas a caixa pode. Assim ele chega a um personagem de nível baixo.' }
		],
		chefes: new Map([
			[3654, { papel: 'O mais resistente dos três', fases: [], resumo: 'São 31 pela caverna na faixa "Lv160 ~ ". Tem o maior HP dos três e só ataca de perto.', golpes: [
				['Brandish Spear', 'Às vezes acerta em área na frente dele.', 'Junte vários e use golpe em área antes que cheguem.', 1],
				['Critical slash e veneno', 'Golpe que ignora a sua defesa, ou que envenena.', 'Green Potion cura o veneno. Não deixe muitos juntarem em você.', 1]] }],
			[3642, { papel: 'O do Sonic Blow', fases: [], resumo: 'São 27 pela caverna na faixa "Lv160 ~ ".', golpes: [
				['Sonic Blow', 'Oito acertos em sequência, de vez em quando.', 'É o golpe que mais tira HP por aqui. Não deixe vários baterem ao mesmo tempo.', 2],
				['Golpe em volta', 'Com dois ou mais atacando, acerta todos em volta.', 'Vale para grupo: não fiquem todos na mesma célula.', 1]] }],
			[3648, { papel: 'O mais numeroso', fases: [], resumo: 'São 37 pela caverna na faixa "Lv160 ~ ", com o menor HP dos três.', golpes: [
				['Cegueira', 'Raramente cega quem está perto.', 'Green Potion ou qualquer cura de cegueira resolve.', 1],
				['Ataque Dark', 'Parte dos golpes é do elemento Dark.', 'Armadura Dark reduz esse dano.', 1]] }]
		]),
		premios: [['Em cada baú, 3 no chão, sorteados entre', [[23142, '15.000 de EXP de base abaixo do nível 100; 1.500 do 100 em diante'], [23143, 'o mesmo, em EXP de classe']]]],
		troca: ['Para que servem os elixires', 'Rendem 10 vezes mais para quem está abaixo do nível 100. Guarde para um personagem novo: o Gift Supplies Clerk faz uma caixa com 5 por 60.000 zeny, e a caixa pode ser trocada.', [23144, 23145]]
	},
	46: {   // npc/re/instances/FridayDungeon.txt
		frase: 'Duas horas na caverna de Geffen, e um rei morto que não quer ser acordado.',
		historia: [
			'Marry Jay cuida das sextas-feiras. Ela solta os monstros, sai, tranca a porta da frente e deixa você caçar até o tempo acabar.',
			'Walter veio antes de você. Encontrou uma escultura coberta de pó com dez buracos, pôs a mão onde não devia e escreveu num bilhete: nunca toque na laje.',
			'O bilhete ainda está no bolso dele, junto com as pedras que ele juntou. São as mesmas que cabem nos buracos.'
		],
		antes: [['warn', 'É uma entrada só', 'Quem sair ou morrer e voltar para a cidade não entra de novo no mesmo dia.'], ['warn', 'As pedras não podem ser trocadas', 'Crafted Stone fica com quem pegou. Em grupo, combinem quem junta as 10 da escultura.']],
		mapas: [['1@md_gef', 'A caverna', 260, 22, 30, 208]],
		etapas: [
			{ t: 'Entre com Marry Jay', m: 0, p: [[106, 129, 'Você chega', 'go', 'r']],
				d: 'Forme um grupo, mesmo que sozinho. O líder escolhe "Prepare Friday Memorial", fala com ela de novo e todos entram com "Enter Friday Memorial".',
				dica: 'Se a espera da semana passada ainda estava registrada, a primeira conversa só limpa. Fale outra vez.' },
			{ t: 'Escolha a dificuldade', m: 0, p: [[110, 129, 'Marry Jay', 'npc', 'l']],
				d: 'Só o líder fala com ela. "LV130 ~ 199" é a fácil e "LV200 + " é a que traz mais pedras e o Lich Lord forte. Em 7 segundos, 100 monstros se espalham pela caverna.',
				dica: 'Na difícil, o corpo e cada baú deixam de 7 a 9 pedras; na fácil, de 5 a 7.' },
			{ t: 'Reviste o corpo de Walter', m: 0, p: [[183, 222, 'The Stranger', 'loot', 'u']],
				d: 'No nordeste há um corpo. Escolha "Investigate the body", leia o bilhete e as Crafted Stones caem no chão. Só acontece uma vez por visita.',
				dica: 'Faça isso primeiro: já é quase uma tentativa na escultura. Vá matando no caminho, que cada morte conta para o próximo passo.' },
			{ t: 'Mate de 100 em 100', m: 0, p: [[212, 212, '1º baú', 'loot', 'r'], [190, 56, '2º baú', 'loot', 'r'], [49, 57, '3º baú', 'loot', 'l'], [44, 211, '4º baú', 'loot', 'l']],
				d: 'A cada 100 mortes do grupo, um baú surge por 3 minutos e larga pedras no chão. A ordem é sempre esta: nordeste, sudeste, sudoeste, noroeste, e recomeça.',
				dica: 'Perto da centésima morte, já esteja a caminho do próximo canto. Os monstros voltam em 10 segundos, em lugar sorteado, e também podem deixar pedras.' },
			{ t: 'Tente a escultura', m: 0, p: [[199, 73, 'Escultura', 'npc', 'r']],
				d: 'Ela só responde depois das primeiras 100 mortes. Clique no lugar marcado e escolha "Try inserting craft stones": gasta 10 pedras e tem 1 chance em 10 de acordar o chefe.',
				dica: 'Falhou? Ela fica 5 minutos sem responder. Volte a caçar e tente de novo: as duas horas dão para várias tentativas. O chefe só vem uma vez por visita.' },
			{ t: 'Chefe: Lich Lord', m: 0, boss: true, p: [[210, 110, 'Lich Lord', 'boss', 'r']],
				d: 'Ele nasce uns 35 passos ao norte da escultura, logo depois do aviso na tela.',
				dica: 'Faça as bênçãos antes de cada tentativa na escultura, porque não há espera. Se apanhar de quem ele não alcança, pode se teleportar para longe.' },
			{ t: 'Saia e encante um acessório', m: 0, p: [[106, 129, 'Entrada', 'go', 'r']],
				d: 'Não há portal de saída: use Butterfly Wing ou espere o tempo. O Amateur Collector fica ao lado de Marry Jay (gef_tower 57,167) e encanta o acessório equipado por 10 pedras e 100.000 zeny.',
				dica: 'Encantar ou limpar apaga as opções aleatórias (afixos) do acessório. As cartas ficam. Ele só aceita os acessórios de uma lista: se recusar o seu, você não gasta nada.' }
		],
		chefes: new Map([
			[3659, { papel: 'O rei que ninguém devia acordar', fases: [30], resumo: 'Esta é a versão da opção "LV200 + ". Na fácil vem uma mais fraca, com 2,5 milhões de HP e um terço do ataque.', golpes: [
				['Hell\'s Judgement', 'A cada 10 segundos, fere todos em 14 células, com menos de 1 segundo de conjuração. É no nível máximo.', 'Não dá tempo de fugir: entre com o HP cheio e cure logo depois.', 2],
				['Meteor Storm', 'Chuva de meteoros em cima de você, várias vezes seguidas, mesmo de longe.', 'Resistência a Fire é a melhor defesa da luta.', 2],
				['Dark Blessing', 'Raramente, derruba o alvo a quase zero de HP.', 'Imunidade a Coma, ou alguém pronto para curar.', 2],
				['Break helm e Critical Wounds', 'Pode quebrar o seu chapéu e reduzir a cura que você recebe.', 'Chapéu que não quebra, ou um reserva.', 1],
				['Dark Illusions', 'Chama 3 ajudantes de cada vez, sempre que há 3 ou menos vivos.', 'Fique no chefe: eles voltam em seguida.', 1],
				['Abaixo de 30%', 'Fica mais rápido e difícil de acertar.', 'Guarde um golpe que não erra para o fim.', 1]] }]
		]),
		premios: [
			['Pedras no chão', [[25235, 'na difícil, 7 a 9 no corpo de Walter e em cada baú; os monstros também deixam']]]
		],
		troca: ['Para que serve a Crafted Stone', 'O Amateur Collector (gef_tower 57,167) encanta acessórios com um efeito sorteado. O Royal Guardian Ring, do Lich Lord, aceita dois. Limpar custa o mesmo e falha 8 em 10 vezes (2 em 10 nesse anel), destruindo o acessório.', [25235, 28483]]
	},
	47: {   // npc/re/instances/PoringVillage.txt
		frase: 'Emily quer o tesouro dos Porings. Os Porings discordam.',
		historia: [
			'Emily procura alguém do nível dela para uma grande aventura: saquear uma vila de Porings. Depois de muita conversa, topa dividir o lucro meio a meio.',
			'Os Porings fecharam os caminhos com cordas e juram que a vila é pobre. Emily acha que é mentira e some para procurar o tesouro enquanto você luta.'
		],
		antes: [['warn', 'É uma entrada por dia', 'Quem morrer e voltar para a cidade não entra de novo até as 4 h.']],
		mapas: [['1@begi', 'A entrada', 240, 92, 10, 104], ['1@begi', 'A vila toda', 240], ['1@begi', 'A clareira do Goldling', 240, 86, 66, 84], ['1@begi', 'A clareira do Amering', 240, 10, 138, 78], ['1@begi', 'O caminho do rei', 240, 54, 76, 162], ['1@begi', 'A clareira do King Poring', 240, 158, 162, 62]],
		etapas: [
			{ t: 'Faça o contrato com Emily', m: 0, p: [[100, 22, 'Você chega', 'go', 'd']],
				d: 'Na primeira vez, cada um escolhe "Proper Reward?" e segue a conversa. Depois, forme um grupo, mesmo que sozinho: o líder escolhe "Create the entrance" e todos entram com "Enter the dungeon".',
				dica: 'Se a espera do dia anterior acabou, a primeira conversa só limpa o registro. Fale outra vez.' },
			{ t: 'Siga Emily até as cordas', m: 0, p: [[106, 30, 'Emily', 'npc', 'u'], [140, 37, 'Emily', 'npc', 'u'], [146, 38, 'Cordas', 'go', 'l']],
				d: 'Chegue perto de Emily para começar. Ela aparece mais à frente, conversa um pouco, e as cordas caem uns 30 segundos depois.',
				dica: 'Os primeiros Porings já estão do outro lado das cordas. Use a espera para as bênçãos.' },
			{ t: '1ª parte: mate 60 Porings', m: 1, p: [[160, 32, 'Começo', 'mob', 'd'], [190, 50, 'Siga', 'mob', 'r'], [166, 67, 'Volte a oeste', 'mob', 'u'], [60, 55, 'Oeste', 'mob', 'd'], [26, 82, 'Suba', 'mob', 'l'], [85, 113, 'Volte a leste', 'mob', 'u']],
				d: 'É um caminho só, em ziguezague. São 63 e bastam 60: quando sobram 3, o resto some e Emily avisa que vem um maior.',
				dica: 'Limpe conforme anda. Se nada acontecer no fim do caminho, você deixou mais de 3 para trás.' },
			{ t: 'Chefe: Hugh Goldling', m: 2, boss: true, p: [[117, 108, 'Luz azul', 'loot', 'u'], [132, 103, 'Hugh Goldling', 'boss', 'd'], [154, 104, 'Cordas', 'go', 'd']],
				d: 'Ele nasce 6 segundos depois do último Poring. Passe antes pela coluna de luz azul e vá para cima dele. As cordas do leste caem 6 segundos após a vitória.',
				dica: 'A luz azul transforma você em Hill Wind por 1 minuto e dá 20 em todos os atributos por 30 segundos. Dá para voltar nela quantas vezes quiser.' },
			{ t: '2ª parte: mais 60', m: 1, p: [[193, 97, 'Leste', 'mob', 'd'], [214, 112, 'Suba', 'mob', 'l'], [190, 143, 'Volte a oeste', 'mob', 'u'], [102, 144, 'Siga reto', 'mob', 'u'], [51, 143, 'Fim', 'mob', 'l']],
				d: 'Passe pelas cordas, suba pelo leste e siga o corredor comprido até o outro lado. São 64, e a parte acaba quando sobram 4.',
				dica: 'Os Porings ficam espalhados pelo corredor. Não corra direto até o fim, ou terá de voltar.' },
			{ t: 'Chefe: Huge Amering', m: 3, boss: true, p: [[37, 165, 'Luz azul', 'loot', 'l'], [42, 173, 'Huge Amering', 'boss', 'l'], [59, 190, 'Cordas', 'go', 'l']],
				d: 'Aparece 4 segundos depois, no canto oeste, ao lado de outra coluna de luz azul. Vencido, as cordas ao norte caem em 6 segundos.',
				dica: 'Ele confunde quem está colado. Com ataque à distância, fique a 3 células ou mais.' },
			{ t: '3ª parte: 32 Marins', m: 4, p: [[59, 190, 'Cordas', 'go', 'l'], [95, 197, 'Marins', 'mob', 'u'], [138, 185, 'Marins', 'mob', 'd'], [175, 199, 'Luz azul', 'loot', 'u']],
				d: 'São 36 Marins em dois grupos, todos no caminho para o leste. Quando sobram 4, o King Poring começa a falar.',
				dica: 'A conversa dele com Emily dura 12 segundos. Já vá para a luz azul, no fim do caminho.' },
			{ t: 'Chefe: King Poring', m: 5, boss: true, p: [[175, 199, 'Luz azul', 'loot', 'u'], [182, 194, 'King Poring', 'boss', 'd']],
				d: 'O rei nasce com 10 Porings que atacam sozinhos. Só ele precisa cair.',
				dica: 'Os 10 Porings são os comuns do campo e caem com qualquer golpe em área. Faça isso antes de cuidar do rei.' },
			{ t: 'Receba a caixa de Emily', m: 5, p: [[199, 186, 'Emily', 'npc', 'd']],
				d: 'Emily aparece ao lado. Cada um fala com ela: ganha a caixa e, na primeira visita, também um Poring Village Leek ou Carrot, equipamento da parte de baixo da cabeça.',
				dica: 'A conversa já leva você para fora. Pegue antes o que o rei deixou no chão.' }
		],
		chefes: new Map([
			[3811, { papel: 'O dono da primeira clareira', fases: [], resumo: 'Só tem um truque. É o mais simples dos três.', golpes: [
				['Atordoar', 'Tenta com frequência atordoar quem está na frente dele, a cada 10 segundos.', 'Lute de longe ou leve algo contra atordoamento.', 1],
				['Ataque comum', 'Tem alcance de 2 células e ataca sozinho.', 'Entre com o efeito da luz azul e termine rápido.', 1]] }],
			[3812, { papel: 'O dono da segunda clareira', fases: [], resumo: 'Igual ao primeiro em tamanho e HP, com outro truque.', golpes: [
				['Wide Confusion', 'Depois de 2 segundos de conjuração, confunde quem está a até 2 células.', 'Viu a barra? Dê três passos para trás.', 1],
				['Ataque comum', 'Tem alcance de 2 células e ataca sozinho.', 'Use a luz azul ao lado (37,165) antes de começar.', 1]] }],
			[3810, { papel: 'O líder da vila', fases: [], resumo: 'Tem o dobro do HP dos outros e um repertório de aventureiro iniciante, sempre com 1 segundo de aviso.', golpes: [
				['Golpes de iniciante', 'Bash, Mammonite, Double Strafe e Fire Ball, um de cada vez.', 'Cada um repete no máximo a cada 9 segundos. Beba poção entre eles.', 2],
				['Veneno e Decrease AGI', 'Envenena ou deixa você lento.', 'Green Potion para o veneno. A lentidão passa com Increase AGI.', 1],
				['Dez Porings', 'Nascem junto com ele e atacam todos ao mesmo tempo.', 'Golpe em área logo no começo.', 1]] }]
		]),
		premios: [
			['Com Emily, em toda visita', [[23302, '1 para cada um, com poções, doces e Fly Wings']]],
			['Com Emily, só na primeira', [[19238, '50% de chance'], [19239, '50% de chance']]]
		],
		troca: ['Para que servem o Leek e o Carrot', 'A Veggie Enchanter, ao lado de Emily (prt_fild05 174,238), põe um efeito sorteado neles por 50 Jellopies e 20.000 zeny. A cada tentativa, há 30% de chance de perder o item.', [19238, 19239, 909]]
	},
	54: {   // npc/re/instances/TwilightGarden.txt e npc/re/quests/quests_17_2.txt (Sweety e Almond, linhas 9152 a 9510)
		frase: 'Lute com Sweety quando ele pedir e conserte as bonecas do jardim.',
		historia: [
			'Sweety era o garoto de cabelo roxo que guiava os Heart Hunters pelo jardim da mansão de Varmundt. Você o derrotou, e os antigos mestres não voltaram para buscar ele.',
			'As bonecas da casa consertaram o corpo dele, quase igual ao delas. A Almond percebeu que ele fica pior quando não tem com quem lutar.',
			'Daí o acordo: ele escolhe a hora, você luta e ela remenda depois. Enquanto isso, ainda há intrusos e bonecas quebradas espalhados pelo jardim.'
		],
		antes: [
			['warn', 'Fale com Sweety antes da Almond', 'Cada um aceita o desafio dele. Sem isso, a Almond não mostra a entrada.'],
			['warn', 'Junte os cores antes da luta', 'Quem vence Sweety e sai, ou morre, não entra mais até o dia seguinte.']
		],
		mapas: [['1@bamq', 'A sala de Sweety', 160, 6, 10, 52, 40, 0], ['1@bamn', 'O jardim', 400, 28, 0, 340]],
		etapas: [
			{ t: 'Aceite o desafio e entre', m: 0, p: [[16, 39, 'Você chega', 'go', 'd']],
				d: 'Na mansão, cada um fala com Sweety (ba_in01 32,250) e escolhe "Apply for battle." e "I can.". Depois fale com a Almond, ao lado: o líder escolhe "Create \'Hey! Sweety\'." e cada um, "Enter \'Hey! Sweety\'.".',
				dica: 'Na primeira vez, fale com a Almond e ouça a história de Sweety antes. A própria Almond dá a missão dos cores quando você pede para entrar.' },
			{ t: 'Vá primeiro ao jardim', m: 0, p: [[16, 39, 'Você chega', 'go', 'd'], [8, 39, 'Portal', 'go', 'u'], [32, 49, 'Sweety', 'npc', 'u'], [37, 59, 'Almond', 'npc', 'd']],
				d: 'Sweety espera parado no centro até alguém falar com ele. Passe pelo portal do lado oeste: ele leva ao jardim e funciona nos dois sentidos.',
				dica: 'Sala vazia e sem portal? Falta o líder: tudo aparece quando ele chega.' },
			{ t: 'Os 16 intrusos', m: 1, p: [[33, 220, 'Você chega', 'go', 'u'], [127, 252, '3', 'mob'], [136, 180, '3', 'mob'], [199, 248, '3', 'mob'], [300, 239, '3', 'mob'], [197, 52, '1', 'mob'], [118, 83, '2', 'mob'], [62, 165, '1', 'mob']],
				d: 'Com a missão da Almond, cada Heart Hunter tem 50% de chance de dar um Core of a Broken Doll, direto na mochila. Você precisa de 10. Eles não voltam a nascer.',
				dica: 'A chance vale para cada membro do grupo que está perto na hora. Andem juntos em vez de dividir o mapa.' },
			{ t: 'As 9 bonecas quebradas', m: 1, p: [[70, 256, '1', 'loot'], [64, 187, '2', 'loot'], [207, 276, '3', 'loot'], [275, 313, '4', 'loot'], [338, 267, '5', 'loot'], [221, 193, '6', 'loot'], [314, 146, '7', 'loot'], [208, 87, '8', 'loot'], [150, 47, '9', 'loot']],
				d: 'Clique em cada boneca caída: 60% de chance de sair um core. Cada uma só pode ser revistada uma vez, por uma pessoa do grupo.',
				dica: 'Pare quando tiver 10. Se faltar, o que você juntou fica guardado e a missão continua na próxima visita.' },
			{ t: 'Chefe: Sweety', m: 0, boss: true, p: [[13, 39, 'Você chega', 'go', 'd'], [32, 49, 'Sweety', 'boss', 'u'], [37, 59, 'Almond', 'npc', 'd']],
				d: 'Volte pelo portal do jardim (33,224), fale com Sweety e escolha "Let\'s go!". Qualquer um pode começar, e ele nasce na hora. Fiquem todos por perto: a vitória só conta para quem está perto dele.',
				dica: 'Não há tempo de preparação depois da resposta. "Wait a bit." só puxa conversa.' },
			{ t: 'Receba os dois prêmios', m: 0, p: [[37, 59, 'Almond', 'npc', 'd']],
				d: 'Fale com a Almond da sala e escolha "Let\'s wrap up.": você volta para a mansão. Lá, fale com Sweety para receber os 4 tickets e com a outra Almond para trocar 10 cores por mais 2.',
				dica: 'São duas entregas separadas, e cada pessoa faz as suas. Fale com Sweety, ou ele não aceita outro desafio.' }
		],
		chefes: new Map([
			[20642, { papel: 'O garoto que não quer parar', fases: [], resumo: 'Uma luta só, sem ajudantes e sem mudança de fase. Esta versão tem dez vezes o HP da que você enfrentou na história.', golpes: [
				['Golpes que não erram', 'O Guided Attack não pode ser desviado, e o Critical Slash ignora a defesa.', 'Não conte só com desvio: tenha HP e cura.', 1],
				['Atordoar e amaldiçoar', 'De perto, pode atordoar e amaldiçoar.', 'Imunidade a atordoamento resolve a parte pior.', 1],
				['Puxão', 'Traz você para cima dele, de até 14 células, quando te persegue ou apanha de longe.', 'Quem luta de longe precisa aguentar uns golpes de perto.', 1],
				['Ganbantein', 'Apaga as magias que ficam no chão perto do alvo.', 'Não dependa de armadilha ou magia de chão para segurar ele.', 1],
				['Critical Wounds', 'Por 30 segundos, a sua cura rende menos.', 'Cure antes de o HP ficar baixo.', 1]] }]
		]),
		premios: [
			['Com Sweety, pela vitória', [[1000103, '4 para cada pessoa que venceu']]],
			['Com a Almond, por 10 cores', [[1000103, '2 para cada pessoa que entrega']]]
		],
		troca: ['Para que serve o Barmil Ticket', 'Na mansão (ba_in01 87,380), 90 viram um módulo automático sorteado. Ao lado, Yeoncheong troca armadura Illusion +9 por Automatic, por 900.', [1000103]]
	},
	55: {   // npc/re/instances/LostFarm.txt
		frase: 'Ajude uma boneca apavorada a colher rabos de Pitaya.',
		historia: [
			'Na mansão de Varmundt há uma estufa onde vivem as Pitayas, plantas que miam, rosnam e mordem. O rabo delas cresce de novo e vira sobremesa no refeitório.',
			'Luina cuida delas e jura que são dóceis. Silk, a colega nova, tem outra opinião: passa o expediente escondida dentro de uma caixa, gritando por socorro.',
			'As Pitayas só soltam o rabo quando estão de bom humor, e o jeito mais rápido de brincar com elas é na pancada.'
		],
		antes: [
			['warn', 'Na primeira vez são três conversas', 'Fale com a boneca e escolha "Huh.". Fale de novo para ouvir a explicação. Só na terceira aparece a opção de criar a dungeon.'],
			['info', 'Os rabos quase não mudam o prêmio', 'São 2 Barmil Tickets com qualquer quantidade, até nenhum. Para dobrar é preciso ter 20, e cada Pitaya solta um só 15% das vezes.']
		],
		mapas: PITAYAS,
		etapas: [
			{ t: 'Salve a caixa que fala', m: 0, p: [[161, 42, 'Você chega', 'go', 'd'], [163, 47, 'Silk', 'npc', 'u']],
				d: 'O líder escolhe "Create Farm Lost in Time" e cada um entra com "Enter the dungeon.". Lá dentro, o líder fala com a caixa e 7 Pitayas aparecem. Mate todas e o líder fala com Silk para levar o grupo adiante.',
				dica: 'Entrar já gasta a vez do dia: quem sai ou volta à cidade não entra de novo. Só o líder conversa com Silk, até o chefe cair.' },
			{ t: 'Mais cinco cantos da fazenda', m: 1, p: [[218, 149, '2º', 'go', 'l'], [86, 101, '3º', 'go', 'r'], [226, 256, '4º', 'go', 'l'], [242, 117, '5º', 'go', 'd'], [116, 165, '6º', 'go', 'r']],
				d: 'Em cada canto é igual: o líder fala com Silk, 7 Pitayas nascem, vocês matam todas, e o líder fala com ela de novo. A segunda conversa leva todos juntos para o canto seguinte.',
				dica: 'Não precisa andar entre os cantos. A caixa avisa quantas Pitayas faltam cada vez que uma cai.' },
			{ t: 'Escolha um lado', m: 1, p: [[116, 165, 'Vocês estão aqui', 'go', 'd'], [38, 253, 'Oeste', 'boss', 'u'], [287, 253, 'Leste', 'boss', 'u']],
				d: 'Depois do 6º canto, vá a pé até um dos dois Big Meow que dormem no caminho. O primeiro que alguém tocar acorda, e o lado fica decidido. O outro manda de volta quem chega perto.',
				dica: 'Prefira o oeste: a caminhada é menor e são 31 Pitayas no total, contra 26 no leste. Não espere Silk terminar de falar, o caminho já está liberado.' },
			{ t: 'Pelo oeste: cinco emboscadas', m: 2, p: [[38, 253, 'Big Meow', 'boss', 'l'], [38, 265, '1', 'mob', 'l'], [38, 296, '2', 'mob', 'l'], [51, 317, '3', 'mob', 'u'], [92, 317, '4', 'mob', 'u'], [135, 317, '5', 'mob', 'd'], [161, 315, 'Silk', 'npc', 'd']],
				d: 'Siga o caminho para o norte e depois para leste. Em cinco pontos surgem 5 Pitayas; no terceiro são 10, e metade nasce atrás de você, perto do ponto 2. Mate todas, inclusive o Big Meow, e chegue à caixa.',
				dica: 'A caixa responde "You must play with all the Pitayas" se sobrou alguma ou se vocês pularam um ponto. Ande sem Hiding nem Cloaking, senão a emboscada não dispara.' },
			{ t: 'Ou pelo leste: a mesma coisa', m: 3, p: [[287, 253, 'Big Meow', 'boss', 'r'], [286, 267, '1', 'mob', 'r'], [287, 296, '2', 'mob', 'r'], [270, 317, '3', 'mob', 'u'], [232, 317, '4', 'mob', 'u'], [195, 317, '5', 'mob', 'd'], [161, 315, 'Silk', 'npc', 'd']],
				d: 'Suba para o norte e vire a oeste. Os cinco pontos soltam 5 Pitayas cada. A regra é igual: todas mortas e nenhum ponto pulado.',
				dica: 'Ainda há o Big Meow para matar: ele também conta. Se a caixa não deixar passar, volte procurando quem ficou.' },
			{ t: 'Chefe: Boss Meow', m: 4, boss: true, p: [[161, 315, 'Silk', 'npc', 'd'], [167, 318, 'Boss Meow', 'boss', 'u'], [135, 317, 'Emboscada', 'mob', 'd'], [195, 317, 'Emboscada', 'mob', 'd']],
				d: 'O líder fala com a caixa e o chefe nasce 2 segundos depois. Nos primeiros 12 segundos, mais 17 Pitayas entram no jardim. Só o chefe precisa morrer.',
				dica: 'Não saia do jardim durante a luta: cada vez que alguém pisa nas entradas do oeste ou do leste, surgem mais 5 Pitayas.' },
			{ t: 'Entregue os rabos a Silk', m: 4, p: [[161, 315, 'Silk', 'npc', 'd']],
				d: 'O líder fala com a caixa e depois com Silk. Aí cada pessoa fala com ela para entregar os rabos e receber os tickets, e escolhe "Go out." para sair.',
				dica: 'Entregue antes de sair: no dia seguinte, a boneca da entrada recolhe os rabos que sobraram e não paga nada. Na primeira vez, fale também com Luina, lá fora.' }
		],
		chefes: new Map([
			[20659, { papel: 'O dono do jardim', fases: [], resumo: 'Na luta, o nome dele é Boss Meow. É todo de fogo: Water é o que mais fere. Solta o Boss Pitaya Tail 15% das vezes, sorteado para cada pessoa por perto.', golpes: [
				['Troca de lugar', 'Puxa você para junto dele, de até 14 células.', 'Contar com a distância não adianta. Tenha a cura pronta.', 1],
				['Muros e pilares de fogo', 'Levanta Fire Walls e deixa Fire Pillars que explodem em quem pisa.', 'Saia do fogo e leve a luta para o chão limpo. Proteção contra Fire ajuda.', 1],
				['Fire Breath', 'Sopro de fogo em linha reta, na direção de quem ele ataca.', 'O resto do grupo fica fora dessa linha.', 1],
				['Golpe que ignora a DEF', 'Acerto crítico, de perto, que não leva em conta a sua defesa.', 'HP cheio vale mais que armadura.', 1],
				['Petrificar', 'Pode transformar em pedra quem ele persegue.', 'Imunidade ou cura de status.', 1]] }]
		]),
		premios: [
			['Com Silk, antes de sair', [[1000103, '2 para cada pessoa, ou 4 com 20 rabos'], [1000103, 'mais 2 por ter o Boss Pitaya Tail']]],
			['Com Luina, só na primeira vez', [[1000103, '20, e mais de 3 milhões de EXP']]]
		],
		troca: ['Para que serve o Barmil Ticket', 'Na mansão (ba_in01 87,380), 90 viram um módulo automático sorteado. Ao lado, Yeoncheong troca armadura Illusion +9 por Automatic, por 900.', [1000103]]
	},
	56: {   // JARDIM, versão normal
		...JARDIM,
		frase: 'Um passeio de barco até as borboletas que não querem visita.',
		etapas: jardim(12, 12, 3, 'Silva Papilia', ''),
		chefes: new Map([
			[20667, { papel: 'A flor do último jardim', fases: [], resumo: 'Sozinha é fraca: 7,4 milhões de HP. O perigo é o ciclo do jardim, que corta o seu HP pela metade.', golpes: [
				...papilas,
				['Wide Petrify e Wide Confusion', 'Petrifica ou confunde quem está a até 8 células.', 'Imunidade ou cura de status.', 1]] }]
		]),
		premios: [['Com Seihyu, ao voltar', [[1000103, '4 pela Silva Papilla'], [1000103, 'mais 4 pela missão da jardineira sumida']]]]
	},
	57: {   // JARDIM, versão difícil
		...JARDIM,
		frase: 'O mesmo passeio, com o jardim inteiro contra você.',
		etapas: jardim(30, 27, 6, 'Gran Papilia', ', com 75 milhões de HP'),
		chefes: new Map([
			[20668, { papel: 'A flor do último jardim', fases: [], resumo: 'Bate três vezes mais forte que a da versão normal e ganha dois golpes em área.', golpes: [
				...papilas,
				['Hell\'s Judgement', 'Golpe em 14 células em volta, com meio segundo de conjuração, a cada 2 minutos.', 'Não dá tempo de sair. Somado à perda de metade do HP, mata: cure assim que voltar da borda.', 2],
				['Earthquake', 'Tremor em 11 células em volta dela, a cada 30 segundos.', 'HP cheio e proteção contra dano Neutral.', 2],
				['Petrificar, confundir e amaldiçoar', 'Pega o jardim quase todo.', 'Imunidade, principalmente para quem cura.', 1]] }]
		]),
		premios: [['Com Seihyu, ao voltar', [[1000103, '4 pela Gran Papilla'], [1000103, 'mais 4 pela missão da jardineira sumida']]]]
	},
	59: {   // SEGURANCA, área 1
		...SEGURANCA,
		frase: 'Prove a Kappa que o laboratório ainda vale o que custa.',
		mapas: [['1@herbs', '1º canteiro', 360, 38, 184, 52, 10], ['1@herbs', '2º canteiro', 360, 93, 172, 92, 10], ['1@herbs', '3º canteiro', 360, 188, 170, 74, 10], ['1@herbs', '4º canteiro', 360, 258, 200, 74, 10], ['1@herbs', 'A sala da Kappa', 360, 140, 34, 90, 10], ['1@herbs', 'A sala da Sigma', 360, 45, 40, 80, 10]],
		etapas: seguranca([16, 21, 28, 31], 'Kappa', 0, 168, 79, '147,80', [[171, 94], [171, 65], [200, 65], [200, 94]]),
		chefes: new Map([
			[20620, { papel: 'A que cuida do dinheiro', fases: [80, 60, 40, 20], resumo: 'Só 9,5 milhões de HP, mas com o escudo cheio vale quase 1 bilhão. Quebre as partes e ela cai num golpe.', golpes: [
				...escudo,
				['Magnum Break e Fire Ball', 'Fogo em volta dela e à distância.', 'Resistência a Fire basta.', 1]] }]
		]),
		premios: [['Com a Sigma', [[1000103, '6 para cada pessoa']]]]
	},
	60: {   // SEGURANCA, área 2
		...SEGURANCA,
		frase: 'Lambda não confia em ninguém, e desta vez ela mesma vai testar.',
		mapas: [['1@herbs', '1º canteiro', 360, 38, 184, 52, 10], ['1@herbs', '2º canteiro', 360, 93, 172, 92, 10], ['1@herbs', '3º canteiro', 360, 188, 170, 74, 10], ['1@herbs', '4º canteiro', 360, 258, 200, 74, 10], ['1@herbs', 'A sala da Lambda', 360, 238, 35, 88, 10], ['1@herbs', 'A sala da Sigma', 360, 45, 40, 80, 10]],
		etapas: seguranca([16, 21, 27, 33], 'Lambda', 1, 275, 80, '240,80', [[299, 95], [299, 64], [272, 64], [272, 95]]),
		chefes: new Map([
			[20621, { papel: 'A que cuida da segurança', fases: [80, 60, 40, 20], resumo: '1 bilhão de HP. Com o escudo cheio, isso vira 100 bilhões: aqui as Guardian Parts decidem a luta.', golpes: [
				...escudo,
				['Combo Attack', 'Uma sequência de golpes que soma muito dano num alvo só.', 'Alguém que aguente na frente, com cura.', 2],
				['Critical Slash', 'Golpe que ignora parte da sua defesa.', 'HP alto ajuda mais que defesa aqui.', 1],
				['Magnum Break e Fire Ball', 'Fogo em volta dela e à distância.', 'Resistência a Fire basta.', 1]] }]
		]),
		premios: [['Com a Sigma', [[1000103, '6 para cada pessoa'], [1000104, '94% de chance, de 1 a 5'], [100161, '6% de chance, no lugar das Soapstones']]]]
	},
	70: {   // npc/re/instances/Wolves.txt (da linha 126 em diante e "Daily quest", linhas 2495 a 3360)
		frase: 'Limpe os jardins do templo de Rachel, zona por zona.',
		historia: [
			'O grosso dos invasores já fugiu do templo de Freyja, em Rachel. Ficaram os guardas que quebraram o juramento e se juntaram aos Heart Hunters.',
			'Eles se escondem nos jardins, vestidos como os guardas leais. Lá dentro, os últimos Heart Hunters ainda procuram o coração guardado no templo.',
			'O templo dividiu os jardins em quatro zonas e manda limpar uma de cada vez, todos os dias. Falta gente, e o Priest da entrada lateral aceita ajuda.'
		],
		antes: [
			['warn', santuario('Pegue as duas missões antes de entrar', 'Pegue só "defected temple guards"'), santuario('Sem elas, a limpeza não dá prêmio. Cada pessoa pega as suas.', 'A outra missão, "Heart Hunters", hoje não chega ao prêmio: no fim dela, o cofre não abre a saída.')],
			['warn', 'Uma entrada por dia, sem volta', 'A espera começa quando você entra. Quem sai ou volta ao ponto de retorno não entra de novo.'],
			['info', 'Só o líder abre o caminho', 'Os guardas e as passagens reagem a ele. O líder precisa estar vivo e na frente.']
		],
		mapas: [['1@nyr', 'Zona 1', 240, 90, 20, 150], ['1@nyr', 'Zona 2', 240, 50, 20, 140], ['1@nyr', 'Zona 3', 240, 2, 20, 152], ['1@nyr', 'Zona 4', 240, 45, 80, 150], ...santuario([['2@nyr', 'O templo', 240], ['2@nyr', 'O cofre', 240, 66, 122, 112]], [])],
		etapas: [
			{ t: 'Ache o Priest e entre', m: 0, p: [[194, 30, 'Você chega', 'go', 'd']],
				d: `Fale com a Ordinary Person (rachel 169,245) e o Priest aparece ao lado. Escolha ${santuario('"Since we\'re doing it, let\'s do both."', '"Raid on the defected temple guards."')} e fale de novo: um abre com "Alright. I'll send the signal." e cada um entra com "I'll proceed.".`,
				dica: 'O Priest não ofereceu a missão? Sobrou uma antiga com você. Escolha "I still have a mission pending!" e pegue a que falta antes de entrar.' },
			{ t: 'Zona 1: siga os guardas', m: 0, p: [[194, 30, 'Você chega', 'go', 'd'], [165, 32, '1', 'mob'], [165, 98, '2', 'mob'], [184, 141, '3', 'mob'], [153, 145, 'Portal', 'go', 'd']],
				d: 'Ouça uns 10 segundos de conversa. O líder chega perto do guarda parado em cada ponto: ele some e nascem 4 ou 5 inimigos em volta e pelos caminhos. Matou todos, o próximo guarda aparece.',
				dica: 'Parece aliado, mas não é: os inimigos se chamam Temple Guard ou Renegade Guard. Na zona toda são 13.' },
			{ t: 'Zona 2: o jardim do meio', m: 1, p: [[146, 145, 'Você chega', 'go', 'u'], [139, 134, '1', 'mob', 'd'], [102, 109, '2', 'mob'], [137, 78, '3', 'mob'], [91, 33, 'Portal', 'go', 'd']],
				d: 'O mesmo esquema, de norte para sul: 2 inimigos no ponto 1, 6 no ponto 2 e 6 no ponto 3. O portal abre no canto sudoeste.',
				dica: 'O guarda do ponto seguinte não aparece? Ainda sobra alguém. Os do ponto 3 ficam entre ele e o portal; os do ponto 2, no centro do jardim.' },
			{ t: 'Zona 3: o jardim oeste', m: 2, p: [[86, 33, 'Você chega', 'go', 'd'], [74, 32, '1', 'mob', 'u'], [54, 61, '2', 'mob'], [65, 108, '3', 'mob'], [88, 146, 'Portal', 'go', 'u']],
				d: 'Agora de sul para norte: 4, 4 e 6 inimigos. O portal abre no canto nordeste.',
				dica: 'O último grupo se espalha para o norte, até 80,140. Limpe subindo e você termina ao lado do portal.' },
			{ t: 'Zona 4: a frente do templo', m: 3, p: [[94, 158, 'Você chega', 'go', 'd'], [108, 167, '1', 'mob'], [107, 178, '2', 'mob', 'u'], [68, 199, 'Ala oeste', 'mob'], [177, 182, 'Ala leste', 'mob']],
				d: 'São 5 inimigos no ponto 1 e 4 no ponto 2, mas eles nascem longe: os do primeiro vão pela ala oeste, até 68,199, e os do segundo pela leste, até 177,182.',
				dica: 'É onde mais se perde tempo. Depois do ponto 1, vá para oeste; depois do ponto 2, para leste.' },
			{ t: 'O capitão e a porta do templo', m: 3, p: [[119, 175, 'Capitão', 'npc', 'd'], [120, 181, 'Portal', 'go', 'u']],
				d: 'O líder fala com o Temple Guard Captain até o fim e o portal abre atrás dele. Cada pessoa precisa passar por esse portal: é nele que a missão dos guardas fica completa.',
				dica: 'Não use Butterfly Wing antes de atravessar. Quem sai pelo jardim fica sem o prêmio.' },
			...santuario([
				{ t: 'Templo: a senha e o depósito 1', m: 4, p: [[35, 222, 'Você chega', 'go', 'r'], [35, 187, 'Capitão', 'npc', 'l'], [35, 171, '1', 'mob', 'l'], [36, 146, '2', 'mob', 'u'], [64, 131, '3', 'mob', 'l'], [56, 104, 'Depósito 1', 'go', 'l'], [51, 57, 'Aparelho', 'npc', 'l']],
					d: 'Desça e ouça o capitão: em 12 segundos ele diz a senha de 4 números. Mate 1 inimigo por ponto e entre no depósito, com mais 4. Saia pelo portal do sul: do lado de fora, o líder digita a senha no aparelho.',
					dica: 'Anote a senha, que muda todo dia e serve para todos os aparelhos. Esqueceu? Clique no capitão em 35,187.' },
				{ t: 'Os depósitos 2 e 3', m: 4, p: [[69, 103, '4', 'mob', 'u'], [106, 78, '5', 'mob', 'u'], [119, 71, 'Depósito 2', 'go', 'd'], [115, 69, 'Aparelho', 'npc', 'r'], [129, 75, '6', 'mob', 'l'], [158, 104, '7', 'mob', 'u'], [183, 104, 'Depósito 3', 'go', 'u'], [184, 100, 'Aparelho', 'npc', 'd']],
					d: 'Repita o caminho: 1 inimigo por ponto e um portal para o depósito. No 2 são 8 inimigos e no 3 são 5. O líder sai, digita a senha no aparelho ao lado do portal e o próximo ponto aparece.',
					dica: 'No depósito 2, os inimigos só nascem quando o líder vai até 94,62, no lado oeste. O aparelho só surge depois que ele sai do depósito limpo.' },
				{ t: 'O cofre', m: 5, boss: true, p: [[120, 126, 'Você chega', 'go', 'l'], [120, 137, 'Portal', 'go', 'l'], [118, 200, 'Resonators', 'boss', 'u'], [120, 141, 'Saída', 'go', 'r']],
					d: 'Mate o inimigo em 174,109, entre pelo centro (120,123) e suba. A conversa dos Heart Hunters leva 36 segundos e termina em luta: 8 comuns e 1 chefe. Saia pelo sul, e o líder digita a senha de novo no aparelho (124,138).',
					dica: 'Entrem todos juntos. Os portais de entrada fecham quando a luta termina.' },
				{ t: 'Saída e prêmio', m: 4, p: [[151, 131, 'Portal', 'go', 'u'], [174, 135, 'Guardas', 'npc', 'r'], [203, 220, 'Saída', 'go', 'd']],
					d: 'O líder passa perto dos guardas em 174,135, e só depois disso cada um sai pelo portal do norte. Em Rachel, fale com o Priest: são 2 Amethyst Fragments por missão.',
					dica: 'Quem sai antes de o líder chegar aos guardas perde a missão de dentro.' }
			], [
				{ t: 'Volte e receba', m: 3, p: [[120, 181, 'Portal', 'go', 'u']],
					d: 'Do outro lado do portal, a sua missão já está completa. Use Butterfly Wing para sair e fale com o Priest, em Rachel: ele entrega os 2 Amethyst Fragments assim que você conversa.',
					dica: 'O Priest sumiu? Fale outra vez com a Ordinary Person. Não siga pelo templo: os inimigos de lá não dão EXP nem itens, e a última sala não tem saída.' }
			])
		],
		chefes: new Map([
			[21311, { papel: 'Os guardas dos jardins', fases: [], resumo: 'Nenhum é chefe de verdade: são 50 guardas comuns pelos quatro jardins, com cerca de 2 milhões de HP cada.', golpes: [
				['Provoke', 'De longe, provoca você e derruba a sua defesa.', 'Tire com cura de status ou mate logo: ele fica sozinho ou em grupos pequenos.', 1],
				['Curse e Stun', 'De perto, pode amaldiçoar e, com chance menor, atordoar.', 'Imunidade a atordoamento ajuda quem anda na frente.', 1],
				['Auto Guard', 'Pode levantar o escudo e bloquear parte dos golpes físicos.', 'Use magia ou golpe de muitos acertos.', 1]] }],
			...santuario([
				[21312, { papel: 'Os Heart Hunters do templo', fases: [], resumo: 'Vêm um a um nos corredores, em grupo nos depósitos e em 8 no cofre, com o nome de Resonator.', golpes: [
					['Magnum Break', 'Com dois ou mais atacantes em volta, explode a cada 5 segundos.', 'Mate de longe ou de uma vez só.', 1],
					['Strip Shield', 'Pode arrancar o seu escudo.', 'Full Chemical Protection impede.', 1]] }],
				[21313, { papel: 'O Resonator do cofre', fases: [], resumo: 'Nasce no meio dos outros 8, em 115,201, e tem quase o mesmo HP deles.', golpes: [
					['Areia e cegueira', 'Joga areia nos olhos e pode cegar.', 'Cura de status, ou imunidade a cegueira.', 1],
					['Combo Attack', 'Vários golpes seguidos no mesmo alvo.', 'Derrube ele antes dos outros.', 1]] }]
			], [])
		]),
		premios: santuario(
			[['Do Priest, na volta', [[1000405, '2 por missão, até 4 para cada pessoa']]]],
			[['Do Priest, na volta', [[1000405, '2 para cada pessoa que cruzou o portal']]]]),
		troca: ['Para que serve o Amethyst Fragment', 'Em wolfvill, Emmet (164,137) troca 350 por uma peça Gray Wolf e também encanta. Asad (167,135) troca 1.050 pela caixa que leva a peça a +7, com 3.000 de reputação, e 2.250 pela de +9, com 4.000.', [1000405, 450177, 100626, 100627]]
	},
	72: {   // VILA, versão normal
		...VILA,
		frase: 'Jante com Schulang e dance com o que sobrou de uma deusa.',
		etapas: vila(35, 35, 35, 16, 2, 'Meio minuto', 26),
		chefes: new Map([
			[21316, { papel: 'A pesquisadora', fases: [70, 50], resumo: '2 bilhões de HP e recebe só 10% do dano: vale 20 bilhões. É do tipo Ghost 2, então leve elemento.', golpes: schulang }],
			[21317, { papel: 'Chefe final', fases: [], resumo: 'Outros 20 bilhões, e muito mais se a luta for longe do lustre.', golpes: freyja }]
		]),
		premios: [['Na luz do lustre', [[1000405, '8 para cada pessoa, ou 10 com reputação 5.000'], [1000471, '10% de chance: o passe da avançada']]]]
	},
	73: {   // VILA, versão avançada
		...VILA,
		frase: 'A mansão sem disfarce. Traga o grupo inteiro e tempo.',
		antes: [...VILA.antes, ['info', 'O passe é gasto quando o líder cria a dungeon', 'Só o líder precisa ter um. Sai da Villa normal ou da avançada, 10% de chance por pessoa.']],
		etapas: vila(80, 70, 80, 48, 4, 'Onze segundos', 90),
		chefes: new Map([
			[21360, { papel: 'A pesquisadora', fases: [70, 50], resumo: '2 bilhões de HP e recebe só 1% do dano: vale 200 bilhões. É a oficial mais longa que existe aqui.', golpes: [
				['Deadly Curse', 'Quem está a até 6 células perde a imunidade a magia por 30 segundos.', 'Golden Thief Bug Card e afins param de funcionar: conte com resistência, não com imunidade.', 1], ...schulang] }],
			[21361, { papel: 'Chefe final', fases: [], resumo: 'Mais 200 bilhões, com quatro círculos na sala em vez de dois.', golpes: [...freyja,
				['Deadly Curse', 'Quem está a até 6 células perde a imunidade a magia por 30 segundos.', 'Conte com resistência, não com imunidade.', 1]] }]
		]),
		premios: [['Na luz do lustre', [[1000405, '8 para cada pessoa, ou 10 com reputação 5.000'], [1000471, '10% de chance: outro passe']]]]
	},
	76: {   // npc/re/instances/IwinPatrol.txt e npc/re/quests/quests_19.txt (Supplier Goror, linha 12862)
		frase: 'Uma ronda na neve com quatro Iwin que não param de falar.',
		historia: [
			'Na Ice Castle, quem vigia as colinas congeladas é a Eagle Patrol, formada só por Iwin. Eles procuram Rgans e avisam quando algo muda na área.',
			'O Captain acha que aventureiros e Iwin deviam andar juntos e pôs você na lista de membros honorários. A ronda de verdade quem faz são os recrutas.',
			'O Corporal Anvil comanda a turma: três soldados mais novos, muito frio e a promessa de uma sopa no fim da ronda.'
		],
		antes: [
			['warn', 'Não saia antes do prêmio', 'Se você sair ou morrer e falar com o Captain, ele dá a ronda do dia por encerrada, sem prêmio.'],
			['info', 'Quase não há luta', 'São 3 monstros soltos no mapa inteiro, com 7 a 8 milhões de HP cada.'],
			['info', 'Cada um faz a sua ronda', 'Os cinco pontos e o prêmio são contados por pessoa, não pelo grupo.'],
			['info', 'Aproveite e fale com o Goror', 'O Supplier Goror (icecastle 97,177) tem uma missão que se faz no mesmo mapa.']
		],
		mapas: [['1@iwp', 'O começo da ronda', 400, 216, 56, 182], ['1@iwp', 'O sul da colina', 400, 92, 36, 200], ['1@iwp', 'O lado oeste', 400, 60, 96, 226], ['1@iwp', 'O norte e a chegada', 400, 130, 220, 178], ['1@iwp', 'A colina toda', 400], ['1@iwp', 'O portão', 400, 350, 205, 48]],
		etapas: [
			{ t: 'Aliste-se com o Captain', m: 0, p: [[380, 229, 'Você chega', 'go', 'u']],
				d: 'Na Ice Castle, o líder escolhe "Report the number of patrols." e depois cada um entra com "I will go on patrol.". Mesmo sozinho, é preciso ter um grupo.',
				dica: 'Na primeira vez, ele conta a história e pede a sua assinatura. Fale de novo para ver as opções.' },
			{ t: 'Mande a patrulha andar', m: 5, p: [[380, 229, 'Você chega', 'go', 'u'], [375, 229, 'Guard Captain', 'npc', 'd'], [370, 230, 'Os quatro Iwin', 'npc', 'r']],
				d: 'Fale com o Guard Captain, ao lado de onde você chega. Qualquer um do grupo pode. Os quatro Iwin saem andando devagar e a ronda inteira deles leva uns 7 minutos.',
				dica: 'Você não precisa acompanhar o passo deles. Só precisa passar por cinco pontos, em ordem, depois que eles liberam cada um.' },
			{ t: '1º ponto: o sudeste', m: 0, p: [[309, 191, 'Caminho', 'go'], [286, 150, 'Caminho', 'go', 'r'], [311, 111, 'Eles liberam aqui', 'npc', 'l'], [279, 80, '1º ponto', 'loot', 'r']],
				d: 'Libera com cerca de 1 minuto e 20 segundos de caminhada. Passe a até 10 células de 279,80: o seu personagem faz cara de surpresa quando conta.',
				dica: 'Chegou antes e ficou esperando em cima? Não conta. Saia umas 12 células e entre de novo.' },
			{ t: '2º ponto: o sudoeste', m: 1, p: [[279, 80, '1º ponto', 'go', 'u'], [192, 56, 'Caminho', 'go', 'd'], [132, 56, 'Eles liberam aqui', 'npc', 'd'], [131, 110, '2º ponto', 'loot', 'l']],
				d: 'Libera com 3 minutos, quando eles chegam a 132,56. Passe a até 10 células de 131,110.',
				dica: 'Sem a carinha de surpresa, o ponto não contou. Eles precisam ser feitos em ordem: faltando um, os seguintes não contam.' },
			{ t: '3º ponto: o oeste', m: 2, p: [[131, 110, '2º ponto', 'go', 'd'], [128, 200, 'Caminho', 'go'], [129, 260, 'Eles liberam aqui', 'npc', 'l'], [145, 306, '3º ponto', 'loot', 'u']],
				d: 'Suba pelo lado oeste. Libera com 4 minutos e 40 segundos, quando eles chegam a 129,260. Passe a até 10 células de 145,306.',
				dica: 'Fly Wing funciona aqui. Se você ficou muito para trás, pode poupar uma boa caminhada.' },
			{ t: '4º ponto: o norte', m: 3, p: [[145, 306, '3º ponto', 'go'], [202, 354, 'Eles liberam aqui', 'npc', 'r'], [240, 373, '4º ponto', 'loot', 'd'], [260, 390, 'Rapaz escondido', 'npc', 'l']],
				d: 'Libera com 5 minutos e 50 segundos. Passe a até 10 células de 240,373.',
				dica: 'Na primeira ronda, um rapaz misterioso aparece em 260,390 quando você passa por aqui. Fale com ele: é ele que faz a história do episódio 19 andar.' },
			{ t: '5º ponto: a descida', m: 3, p: [[240, 373, '4º ponto', 'go', 'u'], [244, 358, 'Eles liberam aqui', 'npc', 'r'], [264, 316, '5º ponto', 'loot', 'd']],
				d: 'Fica logo depois do 4º e libera uns 30 segundos mais tarde, com 6 minutos e 20 segundos. Passe entre 254 e 274 de lado, descendo por 264,320.',
				dica: 'É o ponto que põe a missão em estado de entrega. Sem ele, o Captain não dá nada.' },
			{ t: 'Receba do Captain', m: 3, p: [[264, 320, '5º ponto', 'go', 'l'], [301, 315, 'Captain', 'npc', 'u']],
				d: 'Ele aparece em 301,315 e só paga quando o último Iwin chega, com cerca de 7 minutos. Cada um fala com ele, recebe na hora e volta com "To the Ice Castle..".',
				dica: 'Ele diz que você não patrulhou direito? Faltou um ponto. A ronda já acabou e todos ficam abertos: refaça a volta sozinho, em ordem, e fale de novo.' },
			{ t: 'Extra: a comida escondida', m: 4, p: [[278, 103, '1', 'loot'], [265, 154, '2', 'loot'], [152, 60, '3', 'loot'], [100, 70, '4', 'loot'], [113, 142, '5', 'loot', 'r'], [136, 175, '6', 'loot'], [149, 239, '7', 'loot'], [292, 259, '8', 'loot'], [342, 292, '9', 'loot'], [359, 349, '10', 'loot']],
				d: 'Com a missão do Goror, mexa nos montes de terra ("Look at it") enquanto os Iwin andam. Cada tentativa tem 40% de chance de achar a comida. Basta uma, e ela vai para Goror.',
				dica: 'O monte some por 30 segundos e volta no mesmo lugar, então dá para insistir nele. Em 1 de cada 10 saem 5 insetos.' }
		],
		chefes: new Map(),
		premios: [
			['Do Captain, no fim da ronda', [[1000608, '2 para cada pessoa, 3 com 3.000 de reputação na Ice Castle']]],
			['Do Goror, pela comida', [[1000608, '2 para cada pessoa, 3 com 3.000 de reputação na Ice Castle']]]
		],
		troca: ['Para que serve a Snow Flower', 'Maram, em icas_in 180,61, troca 100 por uma peça Snowflower. Hoyoyo, em 175,63, troca 200 por um cubo que leva essa armadura a +9, a partir de 1.000 de reputação.', [1000608, 450206, 101187]]
	},
	77: {   // npc/re/instances/AirshipDestruction.txt
		frase: 'Embarque com passagem falsa e pare o coração do dirigível.',
		historia: [
			'O dirigível que ronda a Ice Castle não tem piloto. Quem o move é Aquila, um núcleo de energia que pensa, fala e se conserta sozinho.',
			'Destruir Aquila explodiria 10 km em volta, e ele se refaz depois. O plano de Reiji é outro: subir por uma corda, bagunçar tudo por dentro e fugir antes que ele acorde.',
			'Por isso a missão se repete: toda vez que o dirigível volta a andar, alguém precisa subir de novo.'
		],
		mapas: [['1@whl', 'O embarque', 200, 24, 30, 60], ['1@whl', '2ª sala', 200, 32, 68, 42], ['1@whl', 'Compartimento de carga', 200, 18, 98, 70], ['1@whl', 'Área de descanso', 200, 128, 0, 64], ['1@whl', 'Casa de máquinas', 200, 122, 44, 74], ['1@whl', 'A sala do núcleo', 200, 128, 130, 62]],
		etapas: [
			{ t: 'Escolha a sua passagem', m: 0, p: [[32, 53, 'Você chega', 'go', 'd'], [36, 54, 'Robô', 'npc', 'u'], [53, 74, 'Portal', 'go']],
				d: 'O líder usa a corda, e cada um entra por ela. O robô vem até vocês: o líder escolhe "Change seat class" e a classe, que é a dificuldade.',
				dica: 'Economy é a fácil e a padrão. First Class dá o mesmo prêmio da Business e uma relíquia melhor. O portal funciona quando o robô volta ao lugar dele.' },
			{ t: '2ª sala', m: 1, p: [[53, 86, 'Você chega', 'go', 'd'], [44, 92, 'Patrulha', 'mob', 'l'], [53, 97, 'Portal', 'go']], d: 'O líder passa primeiro e a patrulha aparece: 10, 16 ou 31 robôs, conforme a classe. Mate todos.',
				dica: 'Os District Inspectors cortam 90% do dano: deixe os golpes fortes para eles.' },
			{ t: 'Compartimento de carga', m: 2, p: [[53, 110, 'Você chega', 'go'], [54, 140, 'Patrulha', 'mob'], [37, 162, 'Portal', 'go']], d: 'São 40, 47 ou 59 robôs espalhados pelos corredores. O portal fica no canto noroeste.',
				dica: 'Quando faltarem 10, a tela começa a contar quantos restam. Os corredores do leste e do oeste também têm patrulha.' },
			{ t: 'Área de descanso', m: 3, p: [[139, 24, 'Você chega', 'go', 'd'], [165, 34, 'Patrulha', 'mob'], [160, 43, 'Portal', 'go', 'd']], d: 'Mais 9, 17 ou 30 robôs numa sala só.', dica: 'A mais rápida das salas: junte todos e use golpe em área.' },
			{ t: 'Casa de máquinas', m: 4, p: [[160, 53, 'Você chega', 'go', 'd'], [160, 80, 'Patrulha', 'mob'], [160, 117, 'Portal', 'go', 'd']], d: 'A maior: 40, 48 ou 60 robôs.', dica: 'Depois dela, o primeiro portal do dirigível passa a levar direto ao núcleo. Quem morrer volta rápido.' },
			{ t: 'Chefe: Aquila', m: 5, boss: true, p: [[160, 140, 'Você chega', 'go', 'd'], [160, 162, 'Aquila', 'boss', 'd'], [159, 173, 'Interruptor', 'npc', 'u'], [173, 161, 'Amarelo', 'loot', 'd'], [146, 161, 'Amarelo', 'loot', 'd'], [138, 173, 'Verde', 'go'], [138, 146, 'Verde', 'go'], [181, 146, 'Verde', 'go'], [181, 173, 'Verde', 'go']],
				d: 'O líder clica em Aquila e escolhe "I can\'t?". Durante a luta, círculos acendem no chão: leve ele até o que aparecer.',
				dica: 'A outra resposta, "I\'ll just go back", manda o líder de volta ao embarque.' },
			{ t: 'Prêmio e saída', m: 5, p: [[160, 160, 'Portal', 'go', 'r']], d: 'Cada pessoa clica no portal que abre no centro: a primeira vez dá o prêmio, a segunda leva embora.', dica: 'O chefe às vezes deixa uma relíquia no chão. Olhe antes de sair.' }
		],
		chefes: new Map([
			[21531, { papel: 'O núcleo do dirigível', fases: [], resumo: 'O HP depende da passagem: 300 milhões na Economy, 500 na Business e 600 na First Class. Com o escudo de cada uma, isso vale 333 milhões, 1 bilhão e 3 bilhões.', golpes: [
				['Círculo verde: defesa total', 'Depois de perder 100 milhões, pode cortar 99% do dano e entrar em fúria até ser recarregado.', 'Leve ele ao círculo verde: o escudo inteiro some por 5 segundos. É a melhor hora para bater.', 0],
				['Círculo amarelo: sobrecarga', 'Depois de perder 50 milhões, pode entrar em sobrecarga, com o ataque mais alto.', 'Leve ele ao círculo amarelo para acabar com ela.', 1],
				['Proteção automática', 'Depois de perder 5 milhões, avisa e, 2 segundos depois, devolve metade do dano que recebe por 10. Repete a cada 2 minutos e meio.', 'Leu "Be prepared for shock"? Pare de bater por uns 12 segundos.', 2],
				['Robôs de limpeza', 'Vinte robôs que quase não sentem dano surgem pela sala e explodem 15 segundos depois.', 'Não tente matar. Ande para longe do maior grupo, ou acabe com Aquila antes: aí eles somem.', 2],
				['Descontrole', 'Foge de você e acerta de até 8 células.', 'Alguém aperta o interruptor no norte da sala (159,173) por 2 segundos.', 1],
				['Conserto', 'Recupera 100 mil de HP por segundo na Economy e 1 milhão nas outras.', 'Dano baixo demais não vence o conserto: desça a classe na próxima vez.', 1]] }]
		]),
		premios: [
			['Economy', [[1000608, '4 para cada pessoa'], [1000811, '1 para cada pessoa']]],
			['Business e First Class', [[1000608, '9 para cada pessoa'], [1000811, '2 para cada pessoa']]],
			['Do Aquila, 10% de chance', [[102564, 'Economy e Business'], [102565, 'First Class: armas Glacier']]]
		],
		troca: ['Para que serve a Snow Flower', 'Maram, em icas_in 180,61, troca 100 por uma peça Snowflower. Hoyoyo, em 175,63, troca 200 por um cubo que leva essa armadura a +9, e junta os minérios em pedras melhores.', [1000608, 450206, 101187, 1000811]]
	},
	78: {   // npc/re/instances/BaggotLaboratory.txt
		frase: 'A luta contra Juncea, de novo e quantas vezes você quiser.',
		historia: [
			'Bagot dobrou a mente de Juncea e fez dela a sua arma. Você a venceu uma vez, e os pesquisadores guardaram os dados daquele combate.',
			'Arolong montou uma simulação com eles. Não há corredor nem guarda: só a sala, um aparelho e ela.'
		],
		antes: [['info', 'Perdeu? Tente outra vez', 'A espera só começa quando você vence e fala com Arolong.']],
		mapas: [['1@jorlab', 'O laboratório', 120, 32, 38, 52]],
		etapas: [
			{ t: 'Fale com Arolong', m: 0, p: [[57, 45, 'Você chega', 'go']], d: 'Escolha "Lift" e o líder prepara a entrada. Depois, cada um entra pela mesma conversa.', dica: 'Entrar por Arolong é o que dá a missão a cada um. Sem ela, a vitória não conta.' },
			{ t: 'Ligue o aparelho', m: 0, p: [[58, 67, 'Aparelho', 'npc', 'u']], d: 'O líder clica no Summon Device e confirma. Juncea nasce no mesmo lugar, na hora.', dica: 'Não há conversa nem contagem: faça as bênçãos antes de confirmar.' },
			{ t: 'Chefe: Simulation Juncea', m: 0, boss: true, p: [[58, 67, 'Juncea', 'boss', 'u']], d: 'Uma luta direta, sem fases, sem ajudantes e sem mecânica de sala.', dica: 'O ataque dela é o que manda: até 15 mil. Quem fica na frente precisa de HP e cura, ou de desvio.' },
			{ t: 'Volte a Arolong', m: 0, p: [[58, 67, 'Aparelho', 'npc', 'u']], d: 'O aparelho reaparece e leva você para fora. Fale com Arolong para receber o prêmio.', dica: 'Todos precisam estar perto quando ela cai, para a vitória contar para cada um.' }
		],
		chefes: new Map([
			[21533, { papel: 'A cópia de Juncea', fases: [], resumo: '225 milhões de HP e recebe só 10% do dano: vale 2,3 bilhões. Não usa nenhuma skill.', golpes: [
				['Ataque comum', 'É tudo o que ela faz, mas o ATK passa de 15 mil.', 'Desvio alto ou quem aguente na frente resolve a luta inteira.', 2]] }]
		]),
		premios: [['Com Arolong', [[1000811, '1 para cada pessoa que venceu']]]],
		troca: ['Para que serve o Snow Flower Ore', 'Hoyoyo, em icas_in 175,63, troca 5 por uma pedra Snow Flower, e 5 dessas pela seguinte. Elas encantam as armas e armaduras Glacier.', [1000811, 1000608]]
	},
	10000: {   // DIRIGIVEL, versão normal
		...DIRIGIVEL,
		frase: 'Defenda um dirigível dos Gremlins e acalme o capitão a pancadas.',
		etapas: dirigivel('Normal', '1,5 milhão'),
		chefes: new Map([
			[3188, { papel: 'O capitão fora de si', fases: [], resumo: 'Tem metade do HP da versão difícil, mas aqui usa golpes além do tiro comum. O resto da dungeon é igual.', golpes: [
				['Rajada', 'Seis acertos seguidos num alvo a até 7 células, depois de 2 segundos de conjuração.', 'Afaste-se quando vir a barra, ou aguente com HP cheio.', 1],
				['Arrow Repel', 'Empurra você 6 células para trás.', 'Volte para perto. O tiro dele alcança 10 células de qualquer jeito.', 1],
				['Tiro de fogo', 'Troca o elemento do tiro para Fire de vez em quando.', 'Proteção contra Fire ajuda, mas não é necessária.', 1],
				['Espera você', 'Não ataca enquanto não apanha.', 'Prepare as bênçãos e a cura antes do primeiro golpe.', 0]] }]
		])
	}
};
