/**
 * Guia de Quests: episódios, passos e passagens. Sem imports do client: scripts/midgard/test-guia.mjs roda isto no Node.
 * Cada passo foi lido do script do servidor (npc/quests/quests_13_1.txt e npc/re/quests/quests_16_1, 16_2 e 17_1).
 *
 * Passo: { at: valor da variável da história em que ele começa, ou função(estado) que diz se já começou; title, text, map, x, y,
 *          land: ponto onde o Ir deixa (NPC que só aparece ao pisar ali), hunt: mapa e monstros para o Auto Caça,
 *          need: [item, quantidade, dica, mapa e monstros para o Auto Caça], list: [[nome, x, y, feito(estado)]], inst: aviso da instância,
 *          dg: id da instância em DungeonDados.js (abre a ficha dela, #1427), npc: quem abre, quando não é o NPC da ficha }
 * Estado (servidor, quest_guide.hpp): { lv, vars, quests: Map(id -> 0|1|2) }.
 */
const step = (at, title, text, map, x, y, extra) => ({ at, title, text, map, x, y, ...extra });
const done = (s, id) => s.quests.get(id) === 2, v = (s, name) => s.vars[name] || 0;

/** Passagens: [mapa, x, y, mapa de chegada, x, y, o que fazer se não for um portal comum, liberada(estado)]. */
const story = (from, to = 99) => s => v(s, 'ep16_royal') >= from && v(s, 'ep16_royal') <= to;
export const WARPS = [
	['prontera', 156, 358, 'prt_cas', 216, 146],
	['prt_cas', 152, 163, 'prt_cas_q', 150, 8, '', story(1)], ['prt_cas_q', 154, 8, 'prt_cas', 156, 163],
	['prt_cas', 278, 163, 'prt_cas_q', 135, 119, '', story(1)], ['prt_cas_q', 132, 119, 'prt_cas', 274, 163],
	['prt_cas', 216, 184, 'prt_cas', 93, 212], ['prt_cas', 93, 208, 'prt_cas', 216, 180],
	['prt_cas', 178, 148, 'prt_cas', 27, 43], ['prt_cas', 27, 47, 'prt_cas', 178, 152],
	['prt_cas', 197, 148, 'prt_cas', 31, 117], ['prt_cas', 31, 120, 'prt_cas', 197, 152],
	['prt_cas', 235, 148, 'prt_cas', 174, 104], ['prt_cas', 174, 108, 'prt_cas', 235, 152],
	['prt_cas', 253, 148, 'prt_cas', 174, 37], ['prt_cas', 174, 40, 'prt_cas', 253, 152],
	['prt_cas', 164, 177, 'prt_cas', 54, 156], ['prt_cas', 54, 152, 'prt_cas', 164, 172],
	['prt_cas', 268, 176, 'prt_cas', 110, 156], ['prt_cas', 110, 152, 'prt_cas', 268, 172],
	['prt_cas', 188, 258, 'prt_pri00', 54, 134, '', story(2)], ['prt_pri00', 54, 139, 'prt_cas', 182, 258],
	['prt_cas_q', 130, 8, 'prt_cas_q', 30, 28], ['prt_cas_q', 34, 28, 'prt_cas_q', 134, 8],
	['prt_cas_q', 130, 32, 'prt_cas_q', 30, 78], ['prt_cas_q', 34, 78, 'prt_cas_q', 134, 32],
	['prt_cas_q', 130, 56, 'prt_cas_q', 30, 128], ['prt_cas_q', 34, 128, 'prt_cas_q', 134, 56],
	['prt_cas_q', 130, 80, 'prt_cas_q', 30, 178], ['prt_cas_q', 34, 178, 'prt_cas_q', 134, 80],
	['prt_cas_q', 153, 119, 'prt_cas_q', 78, 21], ['prt_cas_q', 74, 21, 'prt_cas_q', 149, 119],
	['prt_cas_q', 153, 143, 'prt_cas_q', 78, 77], ['prt_cas_q', 74, 77, 'prt_cas_q', 149, 143],
	['prt_cas_q', 153, 167, 'prt_cas_q', 78, 131], ['prt_cas_q', 74, 131, 'prt_cas_q', 149, 167],
	['prt_cas_q', 153, 191, 'prt_cas_q', 78, 189], ['prt_cas_q', 74, 189, 'prt_cas_q', 149, 191],
	['prt_cas_q', 26, 30, 'prt_lib', 89, 44, 'Fale com Bell no seu quarto: Nillem aparece e te leva à biblioteca.', story(8, 13)],
	['prt_cas_q', 28, 28, 'prt_lib', 89, 44, 'Fale com Nillem no seu quarto e aceite ir.', story(18)],
	['prt_lib', 56, 61, 'prt_pri00', 53, 128, 'Fale com o Guardian Knight.', story(13, 13)],
	['prt_lib', 9, 24, 'prt_pri00', 53, 128, '', story(14)],
	['prt_lib', 94, 82, 'prt_lib_q', 89, 43, 'Fale com Nillem, ao lado, e use o Dimension Warper que aparece.', story(18)],
	['prt_lib_q', 91, 85, 'prt_lib', 88, 80, 'Fale com Nillem e aceite voltar.', story(22, 22)],
	['prt_lib_q', 9, 25, 'prt_q', 155, 354, '', story(21)], ['prt_q', 155, 358, 'prt_lib_q', 89, 43],
	['prt_q', 157, 334, 'prt_lib', 88, 80, 'Fale com Nillem e escolha voltar ao seu tempo.', story(22, 22)],
	['einbech', 215, 84, 'rebel_in', 21, 41, 'A porta da base é a parede marcada em rosa no minimapa.', s => v(s, 'terra_gloria_main') >= 14], ['rebel_in', 18, 43, 'einbech', 215, 80],
	['rebel_in', 21, 45, 'rebel_in', 40, 43, 'Fale com Lazy.', s => v(s, 'terra_gloria_main') === 14], ['rebel_in', 27, 45, 'rebel_in', 40, 43, 'Fale com Eri para entrar.', s => v(s, 'terra_gloria_main') >= 15],
	['rebel_in', 34, 43, 'rebel_in', 21, 41], ['rebel_in', 88, 80, 'rebel_in', 209, 82], ['rebel_in', 209, 77, 'rebel_in', 87, 75], ['rebel_in', 155, 84, 'rebel_in', 119, 41],
	['rebel_in', 126, 41, 'rebel_in', 158, 83, 'Entre na sala das senhoras, pela porta entre os guardas.', s => v(s, 'terra_gloria_lady_part') > 0 && ![8, 9].includes(v(s, 'terra_gloria_lady_part'))],
	['rebel_in', 177, 30, 'rebel_in', 68, 76, 'Fale com Sorita para sair da sala de espera.'],
	['ein_fild04', 284, 332, 'que_swat', 155, 50, 'Fale com Rookie e aceite entrar na base militar.', s => v(s, 'terra_gloria_main') >= 20],
	['que_swat', 155, 61, 'slabw01', 14, 88], ['slabw01', 10, 88, 'que_swat', 155, 58], ['que_swat', 150, 58, 'ein_fild04', 279, 339, 'Fale com Rookie e escolha sair.', s => v(s, 'terra_gloria_main') >= 23],
	['moc_fild20', 349, 179, 'moc_fild22b', 38, 195, 'Fale com o Rift Guard e aceite entrar.', s => v(s, 'ep13_ryu') > 19]
];

const P = 'prontera', C = 'prt_cas', Q = 'prt_cas_q', L = 'prt_lib', W = 'lhz_in01', JEWEL = 'À venda no Jeweler, em Morocc (154,55)';
const NEW_WORLD = [
	step(0, 'Fale com o Recruiter', 'Aceite a missão escolhendo "Yes, I am interested".', P, 163, 53),
	step(1, 'Fale com o Promotional Staff em Aldebaran', 'Ele vai pedir 300 Jellopy.', 'aldebaran', 127, 138),
	step(2, 'Entregue 300 Jellopy', 'Volte ao mesmo NPC com os itens na mochila.', 'aldebaran', 127, 138, { need: [909, 300, 'Poring e outros monstros fracos', ['prt_fild08', [1002]]] }),
	step(3, 'Fale com o Promotional Staff em Geffen', 'Ele vai pedir duas joias, uma de cada vez.', 'geffen', 90, 67),
	step(4, 'Entregue 1 Emerald', 'É a primeira joia.', 'geffen', 90, 67, { need: [721, 1, JEWEL] }),
	step(5, 'Entregue 1 Ruby', 'É a segunda e última joia.', 'geffen', 90, 67, { need: [723, 1, JEWEL] }),
	step(6, 'Fale com o Promotional Staff em Izlude', 'Ele só confere se você tem nível 70.', 'izlude', 102, 171),
	step(7, 'Chegue ao nível 70 e volte a Izlude', 'O Promotional Staff só aprova a partir desse nível.', 'izlude', 102, 171),
	step(8, 'Volte ao Recruiter', 'Ele encerra os testes e te manda para Lighthalzen.', P, 163, 53),
	step(9, 'Fale com Sikaiz', 'Ele está dentro de um prédio em Lighthalzen.', W, 132, 259),
	step(10, 'Continue a conversa com Sikaiz', 'Fale de novo até ele explicar o Ash-Vacuum.', W, 132, 259),
	step(11, 'Continue a conversa com Sikaiz', 'Ele te manda de volta a Prontera.', W, 132, 259),
	step(12, 'Leve o recado ao Recruiter', 'Ele está em Prontera, no mesmo lugar.', P, 163, 53),
	step(13, 'Volte a Sikaiz', 'Conte o que o Recruiter disse.', W, 132, 259),
	step(14, 'Fale com Sikaiz outra vez', 'Ele pede para levar uma mensagem a Rachel.', W, 132, 259),
	step(15, 'Leve a mensagem ao Alliance Manager', 'Fica no templo Cheshrumnir, em Rachel.', 'ra_temple', 119, 113),
	step(16, 'Volte a Sikaiz', 'Conte que a mensagem foi entregue.', W, 132, 259),
	step(17, 'Fale com Sikaiz outra vez', 'Ele te indica os oficiais.', W, 132, 259),
	step(18, 'Fale com o Officer A', 'O Officer B, ao lado, também serve.', W, 32, 22),
	step(19, 'Fale com o Officer A outra vez', 'Ele libera sua ida ao acampamento.', W, 32, 22),
	step(20, 'Encontre Munkenro no acampamento', 'Siga o caminho depois do Rift Guard.', 'moc_fild22b', 230, 197),
	step(21, 'Fale com Munkenro e aceite o teste', 'Leve poções, por garantia.', 'moc_fild22b', 230, 197),
	step(22, 'Passe no teste de Munkenro', 'Fale com ele de novo. Depois disso, o Novo Mundo está liberado.', 'moc_fild22b', 230, 197)
];
const ROYAL = [
	step(0, 'Fale com o Royal Messenger', 'Aceite o convite. No fim, escolha "I\'ll go right away" para ele te levar ao castelo.', P, 121, 72),
	step(1, 'Siga Bell até o seu quarto', 'Entre no castelo. Bell aparece no caminho e espera no quarto, onde começa a história.', Q, 26, 30),
	step(2, 'Visite as 7 famílias', 'Fale com uma pessoa de cada família. Depois volte a Bell, no seu quarto.', Q, 26, 30, { list: [
		['Heine: Kronecker', 19, 85, s => done(s, 7683)], ['Nerius: Spica', 20, 139, s => done(s, 7684)], ['Walther: Isenhonor', 14, 184, s => v(s, 'ep16_wal') > 1], ['Wigner: Jurgen', 95, 9, s => v(s, 'ep16_wig') > 1],
		['Richard: Po', 93, 74, s => done(s, 5402)], ['Geoborg: Queen', 93, 129, s => v(s, 'ep16_gaobs') > 1], ['Roegenburg: Wolf', 96, 186, s => v(s, 'ep16_lug') > 1]] }),
	step(3, 'Passe pelo corredor do castelo', 'Não há NPC: ande até o ponto marcado e a cena começa sozinha.', C, 177, 164),
	step(4, 'Fale com Spica no salão', 'Ela e Skia estão no banquete.', C, 106, 240),
	step(5, 'Procure Nyhill no corredor', 'Ande até o ponto marcado e a cena começa sozinha.', C, 183, 164),
	step(6, 'Fale com Skia no quarto de hóspedes', 'Ela está com Nyhill, que passou mal.', C, 25, 35),
	step(7, 'Volte a Bell', 'Ele avisa que o ritual vai começar, e Nillem te leva à biblioteca.', Q, 26, 30),
	step(8, 'Participe do ritual', 'Fale com Nillem para criar a instância e entre pelo portal ao lado dele, em 88,90.', L, 91, 85, { dg: 31, inst: 'Precisa de um grupo com você como líder. Pode ser só você.' }),
	step(9, 'Fale com Ian Walther', 'Ele está na biblioteca, perto de onde você volta.', L, 85, 82),
	step(10, 'Fale com Nillem', 'Ele está ao lado.', L, 91, 85),
	step(11, 'Fale com Lindt, o bibliotecário', 'Peça para ver o documento real.', L, 76, 80),
	step(12, 'Fale com Nillem de novo', 'Ele explica como sair da biblioteca.', L, 91, 85),
	step(13, 'Saia pela prisão e fale com Terketh', 'O Guardian Knight, na biblioteca, abre a passagem.', 'prt_pri00', 58, 128),
	step(14, 'Pergunte a Bell o que fazer', 'Ele está no seu quarto.', Q, 26, 30),
	step(15, 'Visite Spica Nerius', 'Se a porta estiver trancada, fale com Bell e aceite o convite.', Q, 18, 136),
	step(16, 'Visite Kronecker Heine', 'No quarto da família Heine.', Q, 19, 85),
	step(17, 'Fale com Nillem no seu quarto', 'Aceite ir com ele à biblioteca.', Q, 28, 28),
	step(18, 'Encontre Nillem no passado', 'Use o Dimension Warper da biblioteca.', 'prt_lib_q', 91, 85),
	step(19, 'Derrote Bijou', 'Fale com Nillem para conectar e entre pelo portal que aparece.', 'prt_lib_q', 91, 85, { dg: 32, inst: 'Instância com o MVP Bijou, nível 115. Precisa de um grupo com você como líder.' }),
	step(20, 'Fale com Nillem', 'Ele quer ver a cidade lá fora.', 'prt_lib_q', 91, 85),
	step(21, 'Encontre Nillem na Prontera do passado', 'Saia da biblioteca pela porta marcada.', 'prt_q', 157, 334),
	step(22, 'Conte tudo a Kronecker', 'Ele está na biblioteca do presente. Se não aparecer, fale antes com Nillem.', L, 80, 79),
	step(23, 'Fale com Friedrich Heine', 'Fim do episódio. Ele também libera Bijou para repetir todo dia.', Q, 21, 83)
];

// ---------------------------------------------------------------- 16.2 (npc/re/quests/quests_16_2.txt e instâncias)
const BASE = 'rebel_in', tg = s => v(s, 'terra_gloria_main'), lady = s => v(s, 'terra_gloria_lady_part');
/** Na base rebelde (terra_gloria_main 16) a ordem é Elena e depois a conversa com os líderes, contada em terra_gloria_lady_part. */
const leaders = n => s => tg(s) > 16 || (tg(s) === 16 && done(s, 14602) && lady(s) >= n);
const TERRA = [
	step(0, 'Fale com Nihil no seu quarto do castelo', 'É o mesmo quarto do 16.1. Ele aparece quando você entra.', Q, 21, 39),
	step(1, 'Fale com Spica', 'Ela está no mesmo quarto.', Q, 23, 36),
	step(2, 'Fale com Nihil de novo', 'Ele te manda atrás de Bruno, em Lighthalzen.', Q, 21, 39),
	step(3, 'Encontre Crux no aeroporto de Lighthalzen', 'Ele conta onde procurar.', 'lhz_airport', 189, 39),
	step(4, 'Procure Bruno no norte da cidade', 'Não há NPC: pise no ponto marcado e a cena começa sozinha.', 'lighthalzen', 186, 293, { land: [186, 293] }),
	step(5, 'Pegue Bruno na favela', 'Fale com ele e derrote o mercenário que aparece.', 'lighthalzen', 309, 263),
	step(6, 'Volte a Nihil', 'Ele está no seu quarto do castelo.', Q, 21, 39),
	step(7, 'Encontre Crux no aeroporto de Juno', 'Ele vai te levar a Lighthalzen.', 'y_airport', 168, 41),
	step(8, 'Fale com Philopontess no hotel', 'Ele aparece quando você entra no quarto do hotel de Lighthalzen.', 'lhz_in02', 239, 148, { land: [238, 150] }),
	step(9, 'Fale com o Unusual person', 'É Lazy, na estação de trem de Einbroch.', 'einbroch', 239, 269),
	step(10, 'Siga Lazy até o buraco', 'Ele espera ao lado de um buraco pequeno na estação. Use o buraco para ir a Einbech.', 'einbroch', 270, 267),
	step(11, 'Fale com Lazy em Einbech', 'Ele está perto de onde você chega.', 'einbech', 46, 208),
	step(12, 'Siga o rastro em Einbech', 'Lazy aparece quando você passa pelo caminho. Siga até a marca.', 'einbech', 76, 131, { land: [94, 127] }),
	step(13, 'Vá ao canto sudeste de Einbech', 'Lazy aparece quando você chega perto.', 'einbech', 217, 82, { land: [200, 79] }),
	step(14, 'Entre na base rebelde e fale com Lazy', 'A porta é a parede ao lado dele, em 215,84.', BASE, 21, 45),
	step(15, 'Tome o chá com Lazy', 'Siga pelo corredor até o salão.', BASE, 86, 61),
	step(16, 'Convença Elena', 'Aceite lutar, vá à sala de espera e entre na sala de Ivan. Você tem 2 minutos para vencer. Depois fale com ela de novo. Sacerdotes podem insistir na conversa, sem luta.', BASE, 70, 78),
	step(leaders(0), 'Fale com o líder Rupert', 'Ele está no segundo andar.', BASE, 122, 71),
	step(leaders(1), 'Passe pelos guardas das senhoras', 'Diga que Rookie te mandou e, no fim, escolha "Shout at him".', BASE, 125, 44),
	step(leaders(2), 'Fale com Dien', 'Ela está na sala das senhoras.', BASE, 164, 88),
	step(leaders(3), 'Fale com Dien outra vez', 'Ela passa a te apoiar.', BASE, 164, 88),
	step(leaders(4), 'Convença Est', 'Ela é a Special Force commander.', BASE, 210, 89),
	step(leaders(5), 'Volte a Rupert', 'Conte que você tem apoio.', BASE, 122, 71),
	step(leaders(6), 'Fale com o Rebellion Guard leader', 'Ele está ao lado de Rupert. Se não aparecer, fale com Rupert.', BASE, 119, 68),
	step(leaders(7), 'Fale com Rupert', 'Ele está ao lado.', BASE, 122, 71),
	step(leaders(8), 'Fale com Dien, ao lado de Rupert', 'Se ela não aparecer, fale com Rupert.', BASE, 121, 69),
	step(leaders(9), 'Feche o acordo com Rupert', 'É a última conversa com os líderes.', BASE, 122, 71),
	step(leaders(10), 'Conte a Lazy que deu certo', 'Ele continua no salão.', BASE, 86, 61),
	step(17, 'Fale com o Rebellion Squadder', 'Ele fica no corredor de entrada e pode te levar até a saída.', BASE, 65, 46),
	step(18, 'Encontre Nihil no hotel de Einbroch', 'Ele aparece quando você entra no quarto.', 'ein_in01', 269, 285, { land: [273, 275] }),
	step(19, 'Tome a base dos Heart Hunters', 'Fale com Julian para criar a instância e entre pelo Striker Unit Commander, ao lado.', 'ein_fild04', 281, 337, { dg: 34, inst: 'Instância com o MVP Heart Hunter Ebel, nível 110. Precisa de um grupo com você como líder.' }),
	step(20, 'Encontre Rookie no laboratório', 'Ele está no fim do corredor do laboratório Werner.', 'slabw01', 236, 91),
	step(21, 'Entre na sala central', 'Fale com Rookie para criar a instância e entre pelo portal em 246,88.', 'slabw01', 236, 91, { dg: 36, inst: 'Instância com o MVP Pet Child, nível 120. Precisa de um grupo com você como líder.' }),
	step(22, 'Leve a Star of Blessing a Nihil', 'Ele está no hotel de Einbroch. Não guarde nem venda a estrela.', 'ein_in01', 269, 285, { land: [273, 275] }),
	step(23, 'Fale com Skia no castelo', 'Ela está no seu quarto.', Q, 18, 37),
	step(24, 'Fale com Philopontess na base militar', 'Rookie, em ein_fild04, te leva até lá. Fim do episódio.', 'que_swat', 145, 57)
];

// ---------------------------------------------------------------- 17.1 (npc/re/quests/quests_17_1.txt): anda por quests, não por uma variável
const PUB = 'pub_cat', R = 'sp_rudus', COR = 'sp_cor', LH = 'lighthalzen', ROOM = { land: [150, 105] }, TABLE = { land: [107, 65] }, CAMP = { land: [160, 84] };
const has = (...ids) => s => ids.some(id => s.quests.get(id) > 0), fin = id => s => done(s, id);
const ILLUSION = [
	step(s => tg(s) >= 25, 'Fale com Nihil no seu quarto do castelo', 'Ele aparece quando você entra.', Q, 21, 39),
	step(s => tg(s) >= 26, 'Fale com Philofontes no bar Cat on a Bullet', 'O bar fica em Einbroch. Ele está no fundo.', PUB, 93, 105),
	step(has(7851), 'Fale com Elena em Rudus', 'É a nova área de operações.', R, 184, 360),
	step(has(7852), 'Fale com Rookie perto do muro', 'Ele pede para investigar os arredores.', R, 193, 284),
	step(has(7853), 'Investigue os 3 pontos do muro', 'Clique no NPC ou no buraco de cada ponto.', R, 304, 266, { list: [['Muro na ferrovia', 304, 266, has(7854)], ['Torre de vigia', 122, 286, has(7855)], ['Buraco pequeno', 27, 300, has(7856)]] }),
	step(has(7857), 'Conte a Rookie o que você viu', 'Ele continua perto do muro.', R, 193, 284),
	step(has(7858), 'Mate 10 Dolor, 10 Venenum e 10 Twin Caput', 'Todos ficam em Rudus. Depois fale com Elena, no ponto marcado.', R, 184, 360, { hunt: [R, [20361, 20363, 20365]] }),
	step(has(7859), 'Conte a Philofontes no bar', 'Ele te leva à sala secreta.', PUB, 93, 105),
	step(has(7860), 'Fale com Philofontes na sala secreta', 'Se você saiu, o Retired Rebellion, em 104,106, te leva de volta.', PUB, 160, 102, ROOM),
	step(fin(7860), 'Fale com o Middle-Aged Man', 'Ele está na mesma sala.', PUB, 163, 102, ROOM),
	step(has(7861), 'Fale com o Republic Guard', 'Ele está em frente ao laboratório de Lighthalzen.', LH, 56, 270),
	step(has(7862), 'Retome o laboratório Regenschirm', 'Fale com Oscar para criar a instância e entrar. Siga até o fim.', LH, 55, 278, { dg: 39, inst: 'Precisa de um grupo com você como líder. Pode ser só você.' }),
	step(fin(7862), 'Volte a Philofontes no bar', 'Ele te manda falar com Lazy.', PUB, 93, 105),
	step(has(7864), 'Fale com Lazy no bar', 'Ele aparece quando você chega perto da mesa.', PUB, 106, 69, TABLE),
	step(has(17000), 'Fale com Lazy na outra mesa', 'Ele mudou de lugar, ali perto.', PUB, 105, 58, TABLE),
	step(has(17001), 'Fale com Kaya Tos', 'Ele está na primeira mesa.', PUB, 109, 71, TABLE),
	step(has(17002), 'Volte a Lazy', 'Ele está na segunda mesa.', PUB, 105, 58, TABLE),
	step(has(17003), 'Encontre Lazy em Einbroch', 'Ele está no lado oeste da cidade.', 'einbroch', 42, 208),
	step(has(17004), 'Encontre Lazy em Lighthalzen', 'Ele está no centro da cidade.', LH, 259, 215),
	step(has(17005), 'Encontre Lazy na favela de Lighthalzen', 'Ele está no leste da cidade.', LH, 336, 266),
	step(has(17006), 'Encontre Lazy em frente à Rekenber', 'Ele está no oeste da cidade.', LH, 108, 163),
	step(has(17007), 'Fale com a Staff da Rekenber', 'É o prédio da empresa, em Lighthalzen.', W, 107, 137),
	step(has(17008), 'Fale com o segundo Staff', 'Ele está em outra sala do prédio.', W, 163, 258),
	step(has(17009), 'Fale com o Laboratory Staff', 'Ele está dentro do Regenschirm.', 'rgsr_in', 161, 85),
	step(has(17010), 'Fale com o Staff do arquivo', 'Também no Regenschirm.', 'rgsr_in', 12, 46),
	step(has(17011), 'Fale com o Secretary', 'De volta ao prédio da Rekenber.', W, 80, 210),
	step(has(17012), 'Fale com o último Staff', 'Também na Rekenber.', W, 32, 264),
	step(has(17013), 'Encontre Kaya Tos no campo', 'Ele aparece quando você chega perto.', 'ein_fild01', 95, 146, { land: [91, 133] }),
	step(has(17014), 'Conte tudo a Philofontes no bar', 'Ele prepara a segunda operação.', PUB, 93, 105),
	step(has(7865), 'Fale com o Rebellion Crew na mina', 'A mina abandonada fica em ein_fild03.', 'ein_fild03', 278, 269),
	step(has(11596), 'Investigue o primeiro ponto', 'Não há NPC: pise no ponto marcado.', 'ein_fild03', 347, 219, { land: [347, 219] }),
	step(has(11597), 'Investigue o segundo ponto', 'Pise no ponto marcado.', 'ein_fild03', 268, 207, { land: [268, 207] }),
	step(has(11598), 'Investigue o terceiro ponto', 'Pise no ponto marcado.', 'ein_fild03', 218, 266, { land: [218, 266] }),
	step(has(11599), 'Volte ao Rebellion Crew', 'Escolha "I\'m going inside".', 'ein_fild03', 278, 269),
	step(has(11600), 'Entre na mina', 'Fale com o Rebellion Crew: "Open the gate" e depois "Go inside". Siga até falar com Dien no fim.', 'ein_fild03', 278, 269, { dg: 40, inst: 'Precisa de um grupo com você como líder.' }),
	step(has(11601), 'Fale com o Rebellion Crew na base', 'É a base escondida em Einbech.', BASE, 68, 41),
	step(has(11602), 'Pegue o amuleto no quarto de Dien', 'Clique na caixa de enfeites, na sala das senhoras.', BASE, 161, 91),
	step(has(11603), 'Entregue o amuleto a Dien', 'Ela está em Os e te leva a Cor. A partir daqui o Miguel fica liberado.', 'sp_os', 252, 359),
	step(fin(11603), 'Fale com a Advance Squad em Cor', 'Se você quer só o Miguel, veja a aba Objetivos: ele já está liberado.', COR, 168, 81),
	step(has(17015), 'Fale com Kaya', 'Ele está no mesmo grupo.', COR, 165, 79, CAMP),
	step(has(17016), 'Fale com Tes', 'Ele está no mesmo grupo.', COR, 166, 81, CAMP),
	step(has(17017), 'Fale com Tes no acampamento', 'Ele foi para o lado oeste de Cor.', COR, 122, 141),
	step(has(17018), 'Fale com Aas', 'Ela está ao lado. Se não aparecer, fale com Tes.', COR, 135, 147),
	step(has(17019), 'Fale com Elena', 'Ela procura o pesquisador que fugiu.', COR, 110, 130),
	step(has(16353), 'Siga Elena', 'Ela está no local da explosão.', COR, 180, 169),
	step(has(16354), 'Capture Elyumina', 'Fale com Elena para criar a instância e entrar. Resolva as duas caixas e derrote EL1-A17T.', COR, 180, 169, { dg: 43, npc: 'Elena Volkova', inst: 'Instância com o MVP EL1-A17T, nível 118. Precisa de um grupo com você como líder.' }),
	step(has(16357), 'Volte a Elena', 'Conte que deu certo.', COR, 180, 169),
	step(has(16358), 'Fale com Goni', 'Ele está na tenda do interrogatório.', COR, 136, 210),
	step(has(16359), 'Fale com Rookie', 'Ele está na mesma tenda. Se não aparecer, fale com Goni.', COR, 135, 216),
	step(has(16360), 'Encontre Rookie na entrada da mansão', 'Fim do episódio.', COR, 255, 285)
];

/** skip: preço, em milhões de zeny, do ticket da Valkyrie (mod standart-npc) que pula a história. */
export const EPISODES = [
	{ id: 'new', name: 'Novo Mundo', info: 'Nível 70. Libera o 16.1', level: 70, steps: NEW_WORLD, at: s => v(s, 'ep13_ryu'), done: s => v(s, 'ep13_ryu') >= 100 || v(s, 'ep13_start') >= 100 },
	{ id: '16.1', name: '16.1 Banquete Real', info: 'Nível 100. MVP Bijou', level: 100, skip: 4, steps: ROYAL, at: s => v(s, 'ep16_royal'), done: s => v(s, 'ep16_royal') >= 24 },
	{ id: '16.2', name: '16.2 Terra Gloria', info: 'MVPs Ebel e Pet Child', skip: 4, steps: TERRA, at: tg, done: s => v(s, 'terra_gloria_main') >= 25 },
	{ id: '17.1', name: '17.1 Illusion', info: 'MVPs Miguel e EL1-A17T', skip: 5, steps: ILLUSION, done: s => done(s, 16360) && done(s, 11603) },
	{ id: '17.2', name: '17.2 Legado do Sábio', info: 'MVPs Red Pepper e Sweety', skip: 5, done: s => v(s, 'ep17_2_main') >= 36 },
	{ id: '18', name: '18 Direction of Prayer', info: 'MVPs Schulang e Freyja', skip: 6, done: s => v(s, 'ep18_main') >= 57 },
	{ id: '19', name: '19 Issgard', info: 'Nível 200. MVP Juncea', level: 200, skip: 7, done: s => v(s, 'ep19_main') >= 100 }
];
export const VALKYRIE = { map: P, x: 128, y: 193 };
/** Objetivos: até qual episódio (inclusive), o que fazer depois e, se libera antes do fim dele, ready(estado). */
export const GOALS = [
	{ id: 'bijou', name: 'Enfrentar a Bijou', until: 1, dg: 32, after: 'Fale com Friedrich Heine no castelo, uma vez por dia, e depois com Nillem.' },
	{ id: 'ebel', name: 'Enfrentar Heart Hunter Ebel', until: 2, dg: 35, ready: s => v(s, 'terra_gloria_main') >= 20, after: 'Fale com Julian, em ein_fild04 281,337.', go: ['ein_fild04', 281, 337] },
	{ id: 'miguel', name: 'Enfrentar o Miguel', until: 3, dg: 41, ready: s => done(s, 11603), after: 'Fale com Est, em sp_cor 163,56, e entre em grupo. Depois repita com o Operation Officer, ao lado.', go: ['sp_cor', 162, 56] }
];

/** Episódio e passo atuais: o primeiro não concluído. step -1 = passos ainda não montados; episode -1 = tudo feito. */
export function current(state) {
	const episode = EPISODES.findIndex(e => !e.done(state));
	if (episode < 0) return { episode, step: -1 };
	const { steps, at } = EPISODES[episode];
	if (!steps) return { episode, step: -1 };
	const value = at?.(state) ?? 0, found = steps.findLastIndex(s => typeof s.at === 'function' ? s.at(state) : s.at <= value);
	return { episode, step: Math.max(0, found) };
}
/**
 * Dungeons que a história libera fora de um passo marcado com `dg` (#1427): id -> [episódio, título do passo em que ela abre ('' = depois do fim), quem dá a missão: [nome, mapa, x, y]].
 * Episódio sem passos escritos: só o nome dele. Ao escrever os passos, ponha aqui o título certo; test-guia.mjs confere com o `need` de DungeonDados.js.
 */
const OPENS = {
	32: ['16.1', '', ['Friedrich Heine', Q, 21, 83]],
	35: ['16.2', 'Encontre Rookie no laboratório'], 37: ['16.2', '', ['Rookie', 'que_swat', 150, 58]],
	41: ['17.1', 'Fale com a Advance Squad em Cor', ['Est', COR, 163, 56]], 42: ['17.1', 'Fale com a Advance Squad em Cor'], 43: ['17.1', ''],
	...Object.fromEntries([53, 54, 55, 56, 57, 58, 59, 60].map(id => [id, ['17.2']])), ...Object.fromEntries([67, 68, 69, 70, 71, 72, 73].map(id => [id, ['18']])), ...Object.fromEntries([74, 75, 76, 77, 78].map(id => [id, ['19']]))
};
/**
 * Caminho do jogador até uma dungeon da história, ou null se ela não depende de um episódio do guia.
 * { episode, step: onde ela abre (step = nº de passos: depois do fim), now, left: passos que faltam (0 = já chegou), missing: primeiro episódio do caminho sem passos escritos, who: quem dá a missão }
 */
export function pathTo(id, state) {
	const now = current(state), at = now.episode < 0 ? [EPISODES.length, 0] : [now.episode, Math.max(0, now.step)], ends = [];
	EPISODES.forEach((e, i) => e.steps?.forEach((s, n) => { if (s.dg === id) ends.push([i, n]); }));
	const [ep, title, who] = OPENS[id] || [];
	if (ep) { const i = EPISODES.findIndex(e => e.id === ep), { steps } = EPISODES[i]; ends.push([i, !steps ? 0 : title ? steps.findIndex(s => s.title === title) : steps.length]); }
	if (!ends.length) return null;
	const written = i => !!EPISODES[i].steps;
	const here = ends.find(([i, n]) => i === at[0] && n === at[1] && written(i));
	const ahead = here ? null : ends.find(([i, n]) => i > at[0] || (i === at[0] && (n > at[1] || !written(i)))), [episode, step] = here || ahead || ends.at(-1);
	let left = 0, missing = '';
	if (ahead) for (let i = at[0]; i <= episode; ++i) {
		if (!written(i)) { missing = EPISODES[i].id; left ||= 1; break; }
		left += (i === episode ? step : EPISODES[i].steps.length) - (i === at[0] ? at[1] : 0);
	}
	return { episode, step, now, left, missing, who };
}
/** O caminho em uma frase, igual nas duas janelas. */
export function pathText(p) {
	if (!p.left) return '';
	const e = EPISODES[p.now.episode];
	if (!e.steps) return `Você está em ${e.name}, e os passos dele ainda não estão no Guia de Quests.`;
	return `Você está em ${e.name}, passo ${p.now.step + 1} de ${e.steps.length}${p.missing ? `. O Guia ainda não tem os passos do ${p.missing}.` : `: ${p.left > 1 ? `faltam ${p.left} passos` : 'falta 1 passo'}.`}`;
}
/** Pontos do passo: os da lista que faltam ou, sem lista pendente, o próprio alvo. */
export function points(s, state) {
	const left = (s.list || []).filter(i => !i[3](state));
	return left.length ? left.map(([, x, y]) => ({ map: s.map, x, y })) : [{ map: s.map, x: s.x, y: s.y }];
}

// ---------------------------------------------------------------- terreno e caminho
/** Terreno do .gat -> { width, height, area: número da área ligada de cada célula, 0 = parede }. walk(i) = dá para pisar. */
export function areas(width, height, walk) {
	const area = new Uint16Array(width * height), queue = new Int32Array(width * height);
	let count = 0;
	for (let start = 0; start < area.length; ++start) {
		if (area[start] || !walk(start)) continue;
		let head = 0, tail = 0;
		area[start] = ++count;
		queue[tail++] = start;
		while (head < tail) {
			const i = queue[head++], x = i % width;
			for (const n of [x ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) if (n >= 0 && n < area.length && !area[n] && walk(n)) { area[n] = count; queue[tail++] = n; }
		}
	}
	return { width, height, area };
}
/** Área do ponto, ou da célula livre mais perto dele (NPC em cima de bloqueio). */
export function areaAt(land, x, y, radius = 3) {
	for (let r = 0; r <= radius; ++r) for (let dy = -r; dy <= r; ++dy) for (let dx = -r; dx <= r; ++dx) {
		const cx = x + dx, cy = y + dy;
		if (Math.max(Math.abs(dx), Math.abs(dy)) === r && cx >= 0 && cy >= 0 && cx < land.width && cy < land.height && land.area[cy * land.width + cx]) return land.area[cy * land.width + cx];
	}
	return 0;
}
/**
 * Próxima parada a pé de `from` até `to`: { x, y, text } no mapa de `from`, ou null se não há caminho conhecido.
 * lands: mapa -> terreno, já carregado para os mapas de WARPS.
 */
export function nextStop(from, to, state, lands) {
	const node = (map, x, y) => lands[map] ? `${map}:${areaAt(lands[map], x, y)}` : '', goal = node(to.map, to.x, to.y), start = node(from.map, from.x, from.y);
	if (!goal || !start) return null;
	if (goal === start) return { x: to.x, y: to.y, text: '' };
	const seen = new Set([start]), queue = [[start, null]];
	for (let i = 0; i < queue.length; ++i) {
		const [here, first] = queue[i];
		for (const [map, x, y, toMap, tx, ty, text, open] of WARPS) {
			if (node(map, x, y) !== here || (open && !open(state))) continue;
			const next = node(toMap, tx, ty), stop = first || { x, y, text: text || 'Siga até a passagem marcada em rosa no minimapa.' };
			if (next === goal) return stop;
			if (next && !seen.has(next)) { seen.add(next); queue.push([next, stop]); }
		}
	}
	return null;
}
