/**
 * As dungeons próprias (épico 86, #1415): a ficha de cada uma, no formato do DungeonDados.js, e o guia, no do DungeonGuias.js.
 * As etapas são as do servidor, na mesma ordem (dungeon_proprias.hpp; test-dungeons.mjs confere): `fazer` é o objetivo que o painel da luta mostra.
 * vida (bilhões), reviver e tempo (minutos) por dificuldade também são os do servidor, para a ficha abrir antes de ele responder.
 */
export const DIFS = ['Normal', 'Difícil', 'Pesadelo'];
export const NOSSAS = [
	{ id: 90001, n: 'Ashen Throne', k: 'n', lv: 250, e: ['demonspace', 76, 53, ''], t: 1500, maps: ['demonspace'], vida: [110, 180, 260], reviver: [3, 3, 1], tempo: [15, 20, 25],
		b: [[30901, 'Umbral Ifrit', 260, 110e9, 100, 7, 4, 6, 2, 0], [30902, 'Ember Guardian', 255, 3.3e9, 100, 3, 3, 0, 2, 0], [30903, 'Frost Guardian', 255, 3.3e9, 100, 1, 3, 0, 2, 0],
			[30904, 'Gale Guardian', 255, 3.3e9, 100, 4, 3, 0, 2, 0], [30905, 'Stone Guardian', 255, 3.3e9, 100, 2, 3, 0, 2, 0]] },
	{ id: 90002, n: 'Frozen Requiem', k: 'n', lv: 250, e: ['dg_frost', 99, 92, ''], t: 1500, maps: ['dg_frost'], vida: [100, 165, 240], reviver: [3, 3, 1], tempo: [15, 20, 25],
		b: [[30910, 'Isolde, the Frost Queen', 262, 100e9, 100, 1, 4, 0, 2, 0], [30912, 'Ice Shard', 255, 2.5e9, 100, 1, 3, 0, 1, 0]] },
	{ id: 90003, n: 'Clockwork Verdict', k: 'n', lv: 250, e: ['dg_clock', 50, 33, ''], t: 1500, maps: ['dg_clock'], vida: [105, 170, 245], reviver: [3, 3, 1], tempo: [15, 20, 25],
		b: [[30920, 'The Last Arbiter', 262, 105e9, 100, 0, 4, 0, 2, 0]] },
	{ id: 90004, n: 'Dawn and Dusk', k: 'n', lv: 250, e: ['dg_twins', 49, 36, ''], t: 1500, maps: ['dg_twins'], vida: [110, 180, 260], reviver: [3, 3, 1], tempo: [15, 20, 25], duas: 1,
		b: [[30930, 'Sunna, the Dawn', 262, 55e9, 100, 6, 4, 8, 2, 0], [30931, 'Mani, the Dusk', 262, 55e9, 100, 7, 4, 6, 2, 0]] },
	{ id: 90005, n: 'Heart of the Grove', k: 'n', lv: 250, e: ['dg_grove', 100, 90, ''], t: 1560, maps: ['dg_grove'], vida: [110, 175, 250], reviver: [3, 3, 1], tempo: [16, 21, 26],
		b: [[30940, 'Brandr, the Burning Warlord', 262, 110e9, 100, 3, 4, 6, 2, 0]] },
	{ id: 90006, n: 'Bone Gambit', k: 'n', lv: 250, e: ['dg_chess', 69, 56, ''], t: 1500, maps: ['dg_chess'], vida: [100, 165, 240], reviver: [3, 3, 1], tempo: [15, 20, 25],
		b: [[30950, 'Morrigan, Lady of Bones', 262, 100e9, 100, 7, 4, 1, 2, 0], [30952, 'Bone Rook', 255, 2.2e9, 100, 7, 3, 1, 2, 0]] },
	{ id: 90007, n: 'The Drowned Core', k: 'n', lv: 250, e: ['dg_core', 62, 250, ''], t: 1560, maps: ['dg_core'], vida: [100, 165, 240], reviver: [3, 3, 1], tempo: [16, 21, 26],
		b: [[30960, 'Nerissa, the Drowned Siren', 262, 100e9, 100, 1, 4, 5, 2, 0]] },
	// Provações (#1533): solo, de uma classe. Os cinco números são os graus, de I a V.
	{ id: 91001, n: 'The Endless Hunt', k: 'n', prova: 'Windhawk', lv: 250, e: ['dg_frost', 99, 92, ''], t: 1200, maps: ['dg_frost'], vida: [0.5, 2, 8, 30, 110], reviver: [1, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20],
		b: [[30970, 'Hati, the Endless Quarry', 252, 0.5e9, 100, 1, 2, 2, 2, 0]] },
	{ id: 91002, n: 'Path of the Heavens', k: 'n', prova: 'Sky Emperor', lv: 250, e: ['dg_twins', 49, 36, ''], t: 1200, maps: ['dg_twins'], vida: [0.5, 2, 8, 30, 110], reviver: [1, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20],
		b: [[30971, 'Astraea, Keeper of the Path', 252, 0.5e9, 100, 6, 2, 8, 2, 0]] },
	{ id: 91003, n: 'Vigil of the Faithful', k: 'n', prova: 'Cardinal', lv: 250, e: ['dg_grove', 100, 90, ''], t: 1500, maps: ['dg_grove'], vida: [0.3, 1, 3, 9, 30], reviver: [1, 1, 1, 0, 0], tempo: [15, 15, 17, 20, 25],
		b: [[30972, 'The Hollow Bishop', 252, 0.3e9, 100, 7, 2, 6, 1, 0]] },
	{ id: 91004, n: 'Library of Elements', k: 'n', prova: 'Arch Mage', lv: 250, e: ['dg_clock', 50, 33, ''], t: 1200, maps: ['dg_clock'], vida: [0.5, 2, 8, 30, 110], reviver: [1, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20],
		b: [[30975, 'The Living Codex', 252, 0.5e9, 100, 0, 4, 0, 2, 0]] },
];
/**
 * O aviso de cada mecânica no painel da luta: (n, segundos, quem, nomes da dungeon) -> [tom, texto]. A chave é a do servidor ("av" em dungeon_motor.hpp).
 * `nomes`, no guia de cada dungeon, troca as palavras: ajudante(s), onda, selo, coracao, chegou, salvos, gemeas.
 */
const PECAS = ['', 'Torre: a linha e a coluna', 'Bispo: as diagonais', 'Cavalo: as casas em L', 'Dama: linha, coluna e diagonais'];
const ESCUDO = ['Water', 'Earth', 'Fire', 'Wind'], CONTRA = ['Wind', 'Fire', 'Water', 'Earth'], ASTROS = ['Sol', 'Lua', 'Estrela'];
export const AVISOS = {
	hora: (n, s) => ['bad', `${n === 1 ? 'É 1 hora' : `São ${n} horas`}: corra para o círculo ${n === 1 ? 'da 1' : `das ${n}`}! ${s} s`],
	salvos: (n, s, q, x) => ['bad', `${x.salvos || 'Corra para um lugar claro'}: ${s} s`],
	ponteiro: n => ['bad', `Ponteiros em sentido ${n > 0 ? 'anti-horário' : 'horário'}: fique logo atrás de um deles`],
	grade: () => ['bad', 'Listras no chão: passe para o vão e, quando explodir, volte'],
	xadrez: n => ['bad', `${PECAS[n] || 'Uma peça'}. Saia das casas marcadas`],
	polar: (n, s) => ['bad', `Cada um no seu lado: ☀ no dourado, ☾ no azul. ${s} s`],
	partilha: (n, s) => ['bad', `Todos no círculo dourado: o meteoro se divide. ${s} s`],
	bomba: (n, s, q) => ['bad', `${q} carrega a marca: longe do grupo! ${s} s`],
	puxao: () => ['bad', 'Redemoinho: ele puxa três vezes. Corra para longe do centro'],
	mare: n => [n < 10 ? 'bad' : 'warn', `Corra! A maré está a ${n} células de quem ficou para trás`],
	portao: n => [n < 10 ? 'bad' : 'warn', `Derrube os guardas para abrir a barreira. Maré a ${n} células`],
	irma: (n, s, q, x) => ['warn', `${x.gemeas[n - 1]} se protegeu: bata em ${x.gemeas[2 - n]}`],
	juntas: (n, s, q, x) => ['bad', `Derrube ${x.gemeas[n - 1]} em ${s} s, ou a irmã se levanta`],
	chegou: (n, s, q, x) => ['bad', x.chegou || 'Um deles passou!'],
	frio: n => [n > 8 ? 'bad' : 'warn', `Frio em ${n} de 10: vá para uma fogueira`],
	elemento: (n, s) => ['info', `Escudo de ${ESCUDO[n - 1]}: use ${CONTRA[n - 1]}${s ? `. Troca em ${s} s` : ''}`],
	astro: (n, s) => ['warn', `${ASTROS[n - 1]} aceso: só de dentro do círculo o golpe vale${s ? `. ${s} s` : ''}`],
};
export const GUIAS = {
	90001: {
		frase: 'Quatro guardiões protegem o Umbral Ifrit. Ele só cai se você derrubar todos.',
		mapas: [['demonspace', 'Sala do trono', 160, 45, 34, 62]],
		historia: [
			'Embaixo do vulcão existe um trono que nunca esfria. Nele foi preso o Umbral Ifrit, um espírito do fogo que aprendeu a queimar também a luz.',
			'Quatro guardiões foram postos ali para vigiá-lo: brasa, gelo, vento e pedra. Com o tempo passaram a servir ao prisioneiro, e agora são eles que o protegem.',
			'Para acabar com ele, é preciso derrubar os guardiões no meio da luta.'],
		etapas: [
			{ t: 'Apague as brasas', fazer: 'Derrote as ondas', d: 'Três ondas de 12 monstros sobem da lava pelos quatro cantos da sala.', dica: 'Fique no centro: eles vêm até você.', m: 0, p: [[76, 53, 'Você chega aqui', 'go', 'd'], [58, 82, 'Brasas', 'mob'], [94, 82, 'Brasas', 'mob'], [58, 45, 'Brasas', 'mob'], [94, 45, 'Brasas', 'mob']] },
			{ t: 'Umbral Ifrit acorda', fazer: 'Leve o chefe a 75%', boss: 1, d: 'Ele marca círculos no chão que explodem quando enchem, e a cada 3 segundos golpeia quem está na mira. A vida dele para em 75%, por mais que você bata.', dica: 'O círculo tira 80% da sua vida máxima. Dois seguidos matam. O grupo no Auto Caça sai sozinho.', m: 0, p: [[76, 64, 'Umbral Ifrit', 'boss']] },
			{ t: 'Os quatro guardiões', fazer: 'Derrube o guardião marcado', boss: 1, d: 'O chefe fica imune. Derrube os guardiões um a um: só o marcado no chão toma dano. No Normal a ordem é a do mapa; no Difícil e no Pesadelo ela é sorteada.', dica: 'O grupo vai atrás de você: ande até o guardião marcado. Se o tempo acabar, a sala explode e todos voltam.', m: 0, p: [[76, 76, '1 Ember', 'mob', 'u'], [87, 64, '2 Frost', 'mob', 'd'], [76, 52, '3 Gale', 'mob', 'd'], [65, 64, '4 Stone', 'mob', 'd']] },
			{ t: 'Chuva de cinzas', fazer: 'Leve o chefe a 50%', boss: 1, d: 'Três círculos caem de uma vez, e Ash Wraiths correm dos cantos até o chefe. A cada 12 segundos, uma onda de calor queima a sala toda.', dica: 'Ash Wraith que encosta nele cura de 1% a 2% da vida, conforme a dificuldade. O anel amarelo no chão mostra onde cada um está.', m: 0, p: [[76, 64, 'Umbral Ifrit', 'boss'], [58, 82, 'Ash Wraith', 'mob'], [94, 82, 'Ash Wraith', 'mob'], [58, 46, 'Ash Wraith', 'mob'], [94, 46, 'Ash Wraith', 'mob']] },
			{ t: 'Eclipse', fazer: 'Quebre o escudo ou entre no círculo claro', boss: 1, d: 'Ele se cobre com um escudo e prepara um golpe que mata quem estiver na sala.', dica: 'Você tem 20 segundos. Se o escudo não vai quebrar a tempo, corra para o círculo claro. O grupo corre sozinho no fim.', m: 0, p: [[92, 80, 'Círculo claro', 'go', 'u'], [76, 64, 'Umbral Ifrit', 'boss', 'd']] },
			{ t: 'Último fôlego', fazer: 'Derrote o Umbral Ifrit', boss: 1, d: 'De 50% ao fim, sem mais paradas. Além dos círculos, dos Ash Wraiths e da onda de calor, vem a coroa de fogo: um círculo grande em volta dele e, logo depois, tudo em volta.', dica: 'Coroa: saia de perto e volte para o miolo. Entre com a vida cheia: calor e círculo juntos derrubam.', m: 0, p: [[76, 64, 'Umbral Ifrit', 'boss']] }],
		chefes: new Map([
			[30901, { papel: 'Chefe', fases: [75, 50], resumo: 'A vida para em 75% e em 50% até você resolver a mecânica. Todo golpe tira parte da vida máxima: o que protege é resistência, cura e não ficar parado.', golpes: [
				['Golpe do trono', 'A cada 3 s, tira 12%, 18% ou 24% da vida máxima de quem ele mira. De longe, vira uma lança de fogo com metade disso.', 'Reduza com resistência a Demon e a chefe; contra a lança, resistência a Fire. O corte vai até 60%.', 1],
				['Onda de calor', 'Abaixo de 75%, a cada 12 s, a sala toda perde 15%, 20% ou 25% da vida máxima.', 'Cure o grupo. Resistência a Fire e armadura de Fire cortam até 60%.', 1],
				['Brasa no chão', 'Um círculo enche, explode e tira 80% da vida máxima.', 'Saia antes de encher.', 2],
				['Guardiões', 'Em 75%, fica imune. Acabou o tempo, a sala explode.', 'Derrube o guardião marcado, um de cada vez, com o elemento certo.', 2],
				['Cinzas vivas', 'Ash Wraiths correm até ele. Cada um que encosta cura de 1% a 2% da vida.', 'Derrube antes que encostem.', 2],
				['Eclipse', 'Em 50%, um golpe que mata qualquer um na sala.', 'Quebre o escudo ou entre no círculo claro.', 2],
				['Coroa de fogo', 'Abaixo de 50%, um círculo grande explode em volta dele. Em seguida explode o anel de fora. Cada um tira 80% da vida máxima.', 'Saia de perto e volte para o miolo.', 2]] }],
			[30902, { papel: 'Guardião do norte', resumo: 'Resiste a Fire.', golpes: [['Brasa', 'Bate forte em quem está perto.', 'Ataque com Water.', 1]] }],
			[30903, { papel: 'Guardião do leste', resumo: 'Resiste a Water.', golpes: [['Gelo', 'Bate forte em quem está perto.', 'Ataque com Wind.', 1]] }],
			[30904, { papel: 'Guardião do sul', resumo: 'Resiste a Wind.', golpes: [['Vento', 'Bate forte em quem está perto.', 'Ataque com Earth.', 1]] }],
			[30905, { papel: 'Guardião do oeste', resumo: 'Resiste a Earth.', golpes: [['Pedra', 'Bate forte em quem está perto.', 'Ataque com Fire.', 1]] }]]),
	},
	90002: {
		frase: 'O frio nunca para de subir. Só as fogueiras mantêm o grupo vivo.',
		nomes: { onda: 'Nevasca', ajudante: 'Derrube o Frost Wraith antes que cure a rainha', ajudantes: 'Derrube os {n} Frost Wraiths antes que curem a rainha', selo: 'Quebre os cristais: cada um vira fogueira' },
		mapas: [['dg_frost', 'Ilha congelada', 200, 71, 81, 56]],
		historia: [
			'A ilha era uma sala de música. Isolde tocava para os afogados do lago, e eles voltavam por uma noite para ouvir.',
			'Na última noite ninguém quis ir embora, e ela congelou o lago para que ficassem. Congelou o som também. Desde então, a música está presa no gelo.',
			'As fogueiras são dos que tentaram entrar antes de você. Ela apaga uma por vez, sem pressa.'],
		etapas: [
			{ t: 'Guarda de gelo', fazer: 'Derrote as ondas', d: 'Duas ondas de 10 Frost Knights vêm dos quatro cantos.', dica: 'Aqui ainda não faz frio. Gaste as habilidades de área.', m: 0, p: [[99, 92, 'Você chega aqui', 'go', 'd'], [84, 118, 'Knights', 'mob'], [114, 118, 'Knights', 'mob'], [84, 100, 'Knights', 'mob'], [114, 100, 'Knights', 'mob']] },
			{ t: 'O frio começa', fazer: 'Leve a rainha a 75%', boss: 1, d: 'O número azul ao lado de cada nome é o frio, de 0 a 10. Fora da fogueira ele sobe; dentro, desce rápido. Ela também atira lanças de gelo que atravessam a ilha inteira.', dica: 'Em 10 de frio, você perde 12% da vida por segundo. Duas das quatro fogueiras ficam acesas, e trocam de lugar a cada 24 segundos.', m: 0, p: [[99, 109, 'Isolde', 'boss'], [85, 109, 'Fogueira', 'loot', 'u'], [113, 109, 'Fogueira', 'loot', 'u'], [99, 123, 'Fogueira', 'loot', 'u'], [99, 95, 'Fogueira', 'loot', 'd']] },
			{ t: 'Ela apaga tudo', fazer: 'Quebre os quatro cristais', boss: 1, d: 'As fogueiras se apagam e quatro cristais surgem em volta. O frio continua subindo. Cada cristal quebrado vira uma fogueira acesa.', dica: 'Quebre o primeiro com todos juntos, para ter onde se aquecer. Se o tempo acabar, a sala congela e os cristais voltam.', m: 0, p: [[87, 121, 'Cristal', 'mob', 'u'], [111, 121, 'Cristal', 'mob', 'u'], [87, 97, 'Cristal', 'mob', 'd'], [111, 97, 'Cristal', 'mob', 'd']] },
			{ t: 'O coro dos afogados', fazer: 'Leve a rainha a 40%', boss: 1, d: 'Frost Wraiths saem das bordas e correm até a rainha. A cada 12 segundos, uma nevasca atinge a ilha inteira.', dica: 'Frost Wraith que encosta nela cura de 1% a 2% da vida. Não deixe para se aquecer quando a nevasca já está vindo.', m: 0, p: [[99, 109, 'Isolde', 'boss'], [81, 109, 'Wraith', 'mob'], [117, 109, 'Wraith', 'mob'], [99, 129, 'Wraith', 'mob', 'r'], [99, 89, 'Wraith', 'mob', 'r']] },
			{ t: 'Silêncio', fazer: 'Derrote Isolde', boss: 1, d: 'Agora as lanças vêm em grade: listras cobrem a ilha, explodem, e logo depois explodem os vãos.', dica: 'Grade: vá para o vão, espere a explosão e volte para onde estava a listra. A fogueira pode ter uma listra em cima: olhe antes de correr.', m: 0, p: [[99, 109, 'Isolde', 'boss']] }],
		chefes: new Map([
			[30910, { papel: 'Rainha do gelo', fases: [75, 40], resumo: 'Os golpes dela não são os piores. Quem mata é o frio de quem esquece de se aquecer.', golpes: [
				['Frio', 'Sobe sozinho longe do fogo. Em 10, tira 12% da vida máxima por segundo.', 'Entre na fogueira com 6 ou 7. Resistência a Water corta até 60% do dano.', 2],
				['Lança de gelo', 'Um risco no chão atravessa a ilha, passando por cima de alguém. Tira 70% da vida máxima.', 'Dê dois passos para o lado.', 2],
				['Grade', 'Listras explodem e, em seguida, os vãos entre elas. 70% cada.', 'Vá para o vão e depois volte.', 2],
				['Toque da rainha', 'A cada 3 s, 10%, 15% ou 20% da vida máxima de quem ela mira. De longe, metade.', 'Resistência a Formless, a chefe e a Water.', 1],
				['Nevasca', 'A cada 12 s, 10%, 14% ou 18% da vida máxima de todos.', 'Cure o grupo. Resistência a Water corta.', 1]] }],
			[30912, { papel: 'Cristal de gelo', resumo: 'Não ataca. Quebrado, vira fogueira.', golpes: [['Gelo antigo', 'Resiste a Water.', 'Ataque com Wind.', 0]] }]]),
	},
	90003: {
		frase: 'Um tribunal onde o juiz é o relógio, e a pergunta é sempre a mesma: que horas são?',
		nomes: { onda: 'Badalada' },
		mapas: [['dg_clock', 'Sala do tribunal', 100, 8, 8, 84]],
		historia: [
			'Todo relógio parado do mundo manda a hora que faltou para algum lugar. O lugar é este.',
			'O último árbitro guarda essas horas e julga quem as desperdiçou. As estátuas em volta são os que responderam errado.',
			'Ele não sai do centro e não tem pressa. Quem tem hora marcada é você.'],
		etapas: [
			{ t: 'Engrenagens soltas', fazer: 'Derrote as ondas', d: 'Três ondas de 8 Clockwork Spiders entram pelos quatro corredores.', dica: 'Fique no centro: elas vêm até você.', m: 0, p: [[50, 33, 'Você chega aqui', 'go', 'd'], [50, 72, 'Spiders', 'mob'], [72, 50, 'Spiders', 'mob'], [28, 50, 'Spiders', 'mob']] },
			{ t: 'Os ponteiros', fazer: 'Leve o árbitro a 70%', boss: 1, d: 'Dois ponteiros (três no Pesadelo) giram pela sala inteira, em fatias que explodem uma depois da outra. O painel diz o sentido. Entre um giro e outro, círculos no chão.', dica: 'Fique perto do centro e ande logo atrás de um ponteiro: a fatia que acabou de explodir é segura. Nem os corredores escapam.', m: 0, p: [[50, 50, 'The Last Arbiter', 'boss']] },
			{ t: 'O julgamento', fazer: 'Corra para a hora certa', boss: 1, d: 'Doze círculos aparecem, como num relógio, e o painel diz a hora. Só o círculo daquela hora é seguro. São 3 perguntas no Normal, 4 no Difícil e 5 no Pesadelo.', dica: '12 fica no norte, 3 no leste, 6 no sul e 9 no oeste. No Normal o círculo certo acende; no Difícil e no Pesadelo, não.', m: 0, p: [[50, 63, '12', 'go', 'u'], [63, 50, '3', 'go', 'r'], [50, 37, '6', 'go', 'd'], [37, 50, '9', 'go', 'l']] },
			{ t: 'Sem direito a recurso', fazer: 'Leve o árbitro a 35%', boss: 1, d: 'Aos ponteiros se juntam as listras: uma leva explode, depois os vãos. A cada 12 segundos, uma badalada atinge todos.', dica: 'Nas listras, vá para o vão e volte. Nunca vêm junto com os ponteiros.', m: 0, p: [[50, 50, 'The Last Arbiter', 'boss']] },
			{ t: 'A sentença', fazer: 'Derrote The Last Arbiter', boss: 1, d: 'Ele volta a perguntar as horas no meio da luta, entre um giro de ponteiros e outro.', dica: 'Antes de cada pergunta, saiba onde você está: do centro, toda hora fica à mesma distância.', m: 0, p: [[50, 50, 'The Last Arbiter', 'boss']] }],
		chefes: new Map([[30920, { papel: 'Juiz do tempo', fases: [70, 35], resumo: 'Não anda. Tudo na sala gira em volta dele, e ficar perto encurta o caminho em quase todo golpe.', golpes: [
			['Ponteiros', 'Fatias da sala explodem em sequência, girando. Cada uma tira 55% da vida máxima.', 'Ande atrás do ponteiro, perto do centro.', 2],
			['Que horas são?', 'Quem não estiver no círculo da hora perde 90% da vida máxima.', 'Leia o painel e corra: 12 no norte.', 2],
			['Listras', 'Faixas explodem, depois os vãos. 70% cada.', 'Vá para o vão e volte.', 2],
			['Minuto perdido', 'Um círculo enche, explode e tira 80% da vida máxima.', 'Saia antes de encher.', 2],
			['Martelo do juiz', 'A cada 3 s, 10%, 15% ou 20% da vida máxima de quem ele mira. De longe, metade.', 'Resistência a Formless e a chefe; de longe, a Ghost.', 1],
			['Badalada', 'Abaixo de 70%, a cada 12 s, 12%, 16% ou 20% da vida máxima de todos.', 'Cure o grupo. Resistência a Ghost corta.', 1]] }]]),
	},
	90004: {
		frase: 'Duas valquírias, uma vida só. Se uma cair sozinha, a outra a levanta.',
		nomes: { onda: 'Luz do templo', gemeas: ['Sunna', 'Mani'] },
		mapas: [['dg_twins', 'Templo das duas irmãs', 100, 6, 6, 88]],
		historia: [
			'Sunna abria o céu de manhã. Mani o fechava à noite. As duas se viam só por um instante por dia, na troca.',
			'Um dia decidiram não trocar mais. Desde então o templo vive nesse instante, meio dia e meio noite, e ninguém mais envelhece ali dentro.',
			'Elas dividem cada ferida. Para acabar com o instante, é preciso derrubar as duas ao mesmo tempo.'],
		etapas: [
			{ t: 'Guardas do dia e da noite', fazer: 'Derrote as ondas', d: 'Duas ondas de 10, metade Dawn Knights (Holy), metade Dusk Knights (Dark).', dica: 'Não use um elemento só: o que fere um lado é fraco no outro.', m: 0, p: [[49, 36, 'Você chega aqui', 'go', 'd'], [36, 58, 'Knights', 'mob'], [62, 58, 'Knights', 'mob'], [36, 42, 'Knights', 'mob'], [62, 42, 'Knights', 'mob']] },
			{ t: 'As duas irmãs', fazer: 'Leve as duas a 70%', boss: 1, d: 'Sunna e Mani lutam juntas. Se uma ficar muito mais ferida que a outra (10% de diferença no Normal, 8% no Difícil, 6% no Pesadelo), ela se protege e não toma dano.', dica: 'A barra de cima é Sunna, a de baixo é Mani. O painel diz em quem bater. O Auto Caça troca sozinho.', m: 0, p: [[44, 50, 'Sunna', 'boss', 'l'], [54, 50, 'Mani', 'boss', 'r']] },
			{ t: 'A guarda do templo', fazer: 'Derrote as ondas', boss: 1, d: 'As irmãs param no centro, protegidas, e chamam duas ondas de 14.', dica: 'Aproveite para curar todo mundo: a próxima parte é a mais confusa.', m: 0, p: [[36, 58, 'Knights', 'mob'], [62, 58, 'Knights', 'mob'], [36, 42, 'Knights', 'mob'], [62, 42, 'Knights', 'mob']] },
			{ t: 'Sol e Lua', fazer: 'Leve as duas a 35%', boss: 1, d: 'O templo se divide em um lado dourado e um azul, e cada personagem recebe um símbolo ao lado do nome: Sol ou Lua. Na explosão, só sobrevive bem quem está no lado do próprio símbolo.', dica: 'Seu símbolo muda a cada vez, e os lados também giram. Olhe o seu nome no painel antes de correr.', m: 0, p: [[44, 50, 'Sunna', 'boss', 'l'], [54, 50, 'Mani', 'boss', 'r']] },
			{ t: 'O último instante', fazer: 'Derrube as duas juntas', boss: 1, d: 'Quando uma chega a zero, fica de joelhos. Você tem 14, 12 ou 10 segundos para derrubar a outra, ou ela se levanta com 12% da vida. Também surge a marca: quem a carrega explode.', dica: 'Desça as duas por igual e guarde as habilidades fortes para o fim. Com a marca (!), afaste-se do grupo.', m: 0, p: [[44, 50, 'Sunna', 'boss', 'l'], [54, 50, 'Mani', 'boss', 'r']] }],
		chefes: new Map([
			[30930, { papel: 'A que abre o céu', fases: [70, 35], resumo: 'Metade da vida da luta é dela. Elemento Holy: ataque com Dark.', golpes: [
				['Vida dividida', 'A mais ferida se protege até a outra alcançar.', 'Troque de alvo quando o painel avisar.', 1],
				['Sol e Lua', 'Quem está no lado errado perde 80% da vida máxima.', 'Vá para o lado do seu símbolo.', 2],
				['Lança do dia', 'Riscos atravessam o templo. 70% da vida máxima.', 'Saia para o lado.', 2],
				['Golpe das irmãs', 'A cada 3 s, cada uma tira 7%, 10% ou 13% da vida máxima de quem mira. De longe, metade.', 'Resistência a Angel, a Demon e a chefe.', 1]] }],
			[30931, { papel: 'A que fecha o céu', fases: [70, 35], resumo: 'A outra metade da vida. Elemento Dark: ataque com Holy.', golpes: [
				['Marca da noite', 'Alguém recebe a marca. Em 5,5 s, ela tira 25% de quem carrega e 80% de quem está perto.', 'Quem tem o ! corre para longe do grupo.', 2],
				['Levantar a irmã', 'Se só uma cair, a outra a levanta com 12% da vida.', 'Derrube as duas dentro do prazo.', 1],
				['Luz do templo', 'Abaixo de 35%, a cada 12 s, 12%, 16% ou 20% da vida máxima de todos.', 'Cure o grupo. Resistência a Holy corta.', 1]] }]]),
	},
	90005: {
		frase: 'Não é você que precisa sobreviver. É a flor.',
		nomes: { onda: 'Onda de brasa', coracao: 'A flor', chegou: 'Um invasor queimou a flor!', ajudante: 'Derrube o Magma Wolf antes que chegue à flor', ajudantes: 'Derrube os {n} Magma Wolves antes que cheguem à flor' },
		mapas: [['dg_grove', 'Clareira das quatro pontes', 200, 34, 32, 136]],
		historia: [
			'No meio do bosque suspenso cresce uma flor que nunca foi plantada. Enquanto ela estiver aberta, nenhuma floresta do mundo morre por completo.',
			'Brandr queimou tudo o que havia embaixo e subiu pelas pontes atrás do que faltava. Ele não quer a flor. Quer o silêncio depois dela.',
			'As quatro pontes levam ao mesmo lugar. Não há quinta ponte por onde fugir.'],
		etapas: [
			{ t: 'As quatro pontes', fazer: 'Não deixe ninguém chegar à flor', d: 'Flame Knights e Magma Wolves entram pelas quatro pontes ao mesmo tempo. Eles não lutam: só andam até a flor. Cada um que chega tira 1 da vida dela.', dica: 'A flor tem 12, 10 ou 8 de vida para a dungeon inteira. Os lobos são mais rápidos: comece por eles.', m: 0, p: [[100, 98, 'A flor', 'loot', 'd'], [100, 150, 'Ponte norte', 'mob'], [150, 98, 'Ponte leste', 'mob'], [100, 46, 'Ponte sul', 'mob'], [50, 98, 'Ponte oeste', 'mob', 'r']] },
			{ t: 'O senhor da guerra', fazer: 'Leve Brandr a 60%', boss: 1, d: 'Brandr chama um meteoro em cima de alguém. O dano é um só e se divide entre quem está no círculo dourado. Enquanto isso, lobos correm pelas pontes até a flor.', dica: 'Meteoro: todos dentro. Se só um segurar, leva a parte de todos; se ninguém entrar, a sala inteira paga.', m: 0, p: [[100, 106, 'Brandr', 'boss'], [100, 98, 'A flor', 'loot', 'd']] },
			{ t: 'Segunda investida', fazer: 'Não deixe ninguém chegar à flor', boss: 1, d: 'Brandr para, protegido, e manda ondas de 12 pelas quatro pontes.', dica: 'As ondas vêm mesmo que a anterior ainda esteja de pé. Fique no centro, onde as quatro pontes se encontram.', m: 0, p: [[100, 98, 'A flor', 'loot', 'd'], [100, 150, 'Ponte norte', 'mob'], [150, 98, 'Ponte leste', 'mob'], [100, 46, 'Ponte sul', 'mob'], [50, 98, 'Ponte oeste', 'mob', 'r']] },
			{ t: 'Cinza ou flor', fazer: 'Derrote Brandr', boss: 1, d: 'Meteoro, lobos, onda de brasa e agora a marca: quem a carrega explode depois de alguns segundos.', dica: 'As duas ordens são opostas: no círculo dourado, todos juntos; com a marca (!), sozinho e longe.', m: 0, p: [[100, 106, 'Brandr', 'boss'], [100, 98, 'A flor', 'loot', 'd']] }],
		chefes: new Map([[30940, { papel: 'Senhor da guerra', fases: [60], resumo: 'Perder a flor é perder a dungeon, mesmo com o grupo inteiro de pé. A vida dela não volta.', golpes: [
			['Meteoro dividido', 'Cai no círculo dourado. O dano é de 25% da vida máxima para cada pessoa viva do grupo, dividido por quem está dentro.', 'Todos no círculo.', 2],
			['Lobos de magma', 'Correm até a flor. Cada um que chega tira 1 da vida dela.', 'Derrube antes que cheguem.', 2],
			['Marca de brasa', 'Em 5,5 s, tira 25% de quem carrega e 80% de quem está perto.', 'Leve para longe do grupo.', 2],
			['Lâmina em chamas', 'A cada 3 s, 12%, 17% ou 22% da vida máxima de quem ele mira. De longe, metade.', 'Resistência a Demon e a chefe; de longe, a Fire.', 1],
			['Onda de brasa', 'Abaixo de 60%, a cada 12 s, 12%, 16% ou 20% da vida máxima de todos.', 'Cure o grupo. Resistência a Fire corta.', 1]] }]]),
	},
	90006: {
		frase: 'O chão é um tabuleiro, e ela joga com as peças que você não quer ver.',
		nomes: { onda: 'Sopro dos mortos', chegou: 'Um peão atravessou o tabuleiro! A sala inteira pagou', salvos: 'Xeque! Corra para uma casa clara', selo: 'Derrube as quatro torres' },
		mapas: [['dg_chess', 'O tabuleiro', 140, 48, 48, 44]],
		historia: [
			'Morrigan perdeu uma partida contra a morte e pediu revanche. A morte aceitou, com uma condição: as peças seriam os que ela já tivesse vencido.',
			'O tabuleiro cresce desde então. As paredes em volta são o que sobrou dos adversários.',
			'Ela não trapaceia. Cada peça se move como sempre se moveu. Só que aqui o movimento explode.'],
		etapas: [
			{ t: 'Os peões avançam', fazer: 'Derrube os peões antes que atravessem', d: 'Três ondas de 6 peões, um por coluna, descem do norte até a última linha, ao sul. Eles não lutam: o que atravessa tira 35%, 45% ou 55% da vida máxima de todos (vários juntos, até 85%).', dica: 'Vêm lado a lado, um em cada coluna. Habilidade de área em linha resolve.', m: 0, p: [[69, 56, 'Você chega aqui', 'go', 'd'], [55, 85, 'Peão', 'mob'], [73, 85, 'Peão', 'mob'], [85, 85, 'Peão', 'mob']] },
			{ t: 'A abertura', fazer: 'Leve Morrigan a 70%', boss: 1, d: 'Ela põe uma peça na casa de alguém, e as casas do movimento dela explodem. Torre: linha e coluna. Bispo: diagonais. Cavalo: em L.', dica: 'Contra a torre, saia na diagonal. Contra o bispo, saia reto. Contra o cavalo, vá para a casa ao lado: ele nunca acerta a vizinha.', m: 0, p: [[69, 70, 'Morrigan', 'boss']] },
			{ t: 'As quatro torres', fazer: 'Derrube as quatro torres', boss: 1, d: 'Morrigan se protege e quatro Bone Rooks surgem nos cantos. As peças continuam explodindo. Pode ser em qualquer ordem.', dica: 'As torres não andam. Se o tempo acabar, o tabuleiro explode e elas voltam.', m: 0, p: [[55, 55, 'Rook', 'mob'], [84, 55, 'Rook', 'mob'], [55, 84, 'Rook', 'mob'], [84, 84, 'Rook', 'mob']] },
			{ t: 'O meio do jogo', fazer: 'Leve Morrigan a 40%', boss: 1, d: 'As peças vêm mais rápido e, a cada 12 segundos, o sopro dos mortos atinge todos. No Difícil e no Pesadelo entra a dama: linha, coluna e diagonais.', dica: 'Contra a dama, o salto do cavalo salva: duas casas para um lado e uma para o outro.', m: 0, p: [[69, 70, 'Morrigan', 'boss']] },
			{ t: 'Xeque', fazer: 'Esteja numa casa clara na hora', boss: 1, d: 'O tabuleiro inteiro explode, menos algumas casas claras: 5 no Normal, 4 no Difícil, 3 no Pesadelo. São 3 ou 4 rodadas.', dica: 'No Difícil e no Pesadelo as casas claras somem do chão antes da explosão. Decore uma e corra.', m: 0, p: [[69, 70, 'Morrigan', 'boss']] },
			{ t: 'Xeque-mate', fazer: 'Derrote Morrigan', boss: 1, d: 'Peças, xeques e o sopro dos mortos, tudo na mesma partida. A dama agora aparece em qualquer dificuldade.', dica: 'Fique perto do meio: de lá, toda casa está a poucos passos.', m: 0, p: [[69, 70, 'Morrigan', 'boss']] }],
		chefes: new Map([
			[30950, { papel: 'A dona do tabuleiro', fases: [70, 40], resumo: 'Quem conhece o movimento das peças sabe para onde correr antes de olhar o chão.', golpes: [
				['Peças', 'As casas do movimento da peça explodem. 70% da vida máxima.', 'O painel diz a peça: saia pelo caminho que ela não faz.', 2],
				['Xeque', 'Tudo explode, menos as casas claras. 90% da vida máxima.', 'Corra para uma casa clara e fique.', 2],
				['Toque de osso', 'A cada 3 s, 10%, 15% ou 20% da vida máxima de quem ela mira. De longe, metade.', 'Resistência a Undead e a chefe; de longe, a Dark.', 1],
				['Sopro dos mortos', 'Abaixo de 70%, a cada 12 s, 12%, 16% ou 20% da vida máxima de todos.', 'Cure o grupo. Resistência a Dark corta.', 1]] }],
			[30952, { papel: 'Torre', resumo: 'Fica no canto e não anda.', golpes: [['Muralha', 'Resiste a Dark.', 'Ataque com Holy.', 0]] }]]),
	},
	90007: {
		frase: 'O mar quer o corredor de volta. Corra, e só pare de correr quando ela começar a cantar.',
		nomes: { onda: 'Maré de sal', salvos: 'A água vai subir! Corra para uma ilha clara' },
		mapas: [['dg_core', 'O anel e o núcleo', 300], ['dg_core', 'Salão da sereia', 300, 124, 28, 52]],
		historia: [
			'Os antigos cavaram um anel no fundo do mar para guardar uma máquina. Nerissa cantava do lado de fora, e um dia alguém abriu a porta para ouvir melhor.',
			'A máquina parou. O mar entrou, ficou e aprendeu o caminho.',
			'Toda vez que alguém pisa no corredor, ele acorda e vem conferir quem é.'],
		etapas: [
			{ t: 'A maré vem atrás', fazer: 'Corra pelo corredor até o salão', d: 'A maré avança atrás do grupo pelo corredor. Três barreiras fecham o caminho; cada uma cai quando os guardas dela morrem. Com barreira fechada, a maré vem na metade da velocidade.', dica: 'Desça pelo anel, entre na ponte do oeste e, no centro, siga para o sul. Dentro da água, 20% da vida por segundo. Chegou um, chega o grupo todo.', m: 0, p: [[62, 250, 'Você chega aqui', 'go', 'r'], [27, 196, 'Barreira 1', 'mob', 'r'], [75, 150, 'Barreira 2', 'mob', 'u'], [149, 89, 'Barreira 3', 'mob', 'r'], [149, 57, 'O salão', 'go', 'r']] },
			{ t: 'A sereia', fazer: 'Leve Nerissa a 60%', boss: 1, d: 'Um redemoinho se abre no centro e puxa o grupo três vezes. Depois do último puxão, o centro explode. Entre um e outro, círculos no chão.', dica: 'Corra para fora já no primeiro puxão, sem esperar. Quem já está longe é puxado para um lugar ainda seguro.', m: 1, p: [[149, 57, 'Nerissa', 'boss']] },
			{ t: 'A água sobe', fazer: 'Esteja numa ilha clara na hora', boss: 1, d: 'O salão inunda, menos em algumas ilhas claras: 3 no Normal, 2 no Difícil e no Pesadelo. São 3, 4 ou 5 vezes.', dica: 'As ilhas mudam de lugar a cada vez. Olhe o salão inteiro antes de escolher.', m: 1, p: [[137, 65, 'Ilha', 'go'], [162, 65, 'Ilha', 'go'], [137, 52, 'Ilha', 'go'], [162, 52, 'Ilha', 'go'], [149, 38, 'Ilha', 'go', 'r']] },
			{ t: 'A última canção', fazer: 'Derrote Nerissa', boss: 1, d: 'Redemoinho, inundação, jatos de água que cruzam o salão e a maré de sal, que atinge todos a cada 12 segundos.', dica: 'Depois de cada redemoinho, já procure com os olhos onde as ilhas costumam nascer.', m: 1, p: [[149, 57, 'Nerissa', 'boss']] }],
		chefes: new Map([[30960, { papel: 'A que chama a maré', fases: [60], resumo: 'Ela mexe no lugar onde você está. Quase todo golpe se resolve com a posição certa.', golpes: [
			['Maré do corredor', 'Dentro da água, 20% da vida máxima por segundo.', 'Não pare, e derrube os guardas juntos.', 2],
			['Redemoinho', 'Puxa três vezes, até 4 células, e o centro explode: 80% da vida máxima.', 'Corra para longe do centro o tempo todo.', 2],
			['Inundação', 'Quem não está numa ilha perde 90% da vida máxima.', 'Corra para uma ilha clara.', 2],
			['Jato de água', 'Riscos cruzam o salão. 70% da vida máxima.', 'Saia para o lado.', 2],
			['Mão fria', 'A cada 3 s, 11%, 16% ou 21% da vida máxima de quem ela mira. De longe, metade.', 'Resistência a Fish e a chefe; de longe, a Water.', 1],
			['Maré de sal', 'Abaixo de 60%, a cada 12 s, 12%, 16% ou 20% da vida máxima de todos.', 'Cure o grupo. Resistência a Water corta.', 1]] }]]),
	},
	91001: {
		frase: 'Um lobo que corre atrás da lua desde sempre. De perto ele mata; de longe, ele some.',
		mapas: [['dg_frost', 'Campo de gelo', 200, 65, 75, 70]],
		historia: ['Hati persegue a lua desde a primeira noite, e nunca a alcançou. Quem o caça aprende o que é correr atrás de algo que não para.',
			'Só um Windhawk entra: aqui, quem não acerta de longe não acerta nunca.'],
		etapas: [
			{ t: 'A matilha', fazer: 'Derrube os lobos', d: 'Duas levas de lobos chegam pelos quatro cantos.', dica: 'Fique no centro e derrube um lado de cada vez.', m: 0, p: [[99, 92, 'Você chega aqui', 'go', 'd'], [84, 118, 'Lobos', 'mob'], [114, 118, 'Lobos', 'mob'], [84, 100, 'Lobos', 'mob'], [114, 100, 'Lobos', 'mob']] },
			{ t: 'Hati', fazer: 'Leve o chefe a 60%', boss: 1, d: 'Ele some e reaparece longe de você a cada 6 a 9 segundos. Em volta dele, um círculo explode sem parar.', dica: 'Não corra atrás: vire e atire. Se ele surgir perto, dê um passo para fora do círculo.', m: 0, p: [[99, 109, 'Hati', 'boss']] },
			{ t: 'A noite inteira', fazer: 'Derrote Hati', boss: 1, d: 'Além de sumir, ele risca a sala com lanças de gelo.', dica: 'Saia da faixa primeiro, atire depois.', m: 0, p: [[99, 109, 'Hati', 'boss']] }],
		chefes: new Map([[30970, { papel: 'A caça', fases: [60], resumo: 'Não fica parado. Quase todo o dano dele é evitado por quem luta de longe.', golpes: [
			['Salto', 'Some e aparece a 8 a 13 células de você.', 'Mire de novo na hora; não persiga.', 0],
			['Círculo de gelo', 'Explode em volta dele e tira 60% da vida máxima.', 'Não fique a menos de 5 células.', 2],
			['Lanças', 'Riscos que atravessam a sala e tiram 70%.', 'Saia da faixa antes de encher.', 2],
			['Mordida', 'A cada 3 s, de 6% a 20% da vida, conforme o grau.', 'Resistência a Brute e a chefe reduz. De longe, só metade.', 1]] }]]),
	},
	91002: {
		frase: 'Sol, Lua e Estrela acendem um de cada vez. Ela só sente o golpe de quem está no astro certo.',
		mapas: [['dg_twins', 'Plataforma do céu', 100, 14, 16, 70]],
		historia: ['O caminho do céu tem três pontos, e ninguém os atravessa ao mesmo tempo. Astraea guarda a ordem deles desde que o primeiro astro se acendeu.',
			'Só um Sky Emperor entra: ela não ensina a quem não sabe ler o céu.'],
		etapas: [
			{ t: 'As sentinelas', fazer: 'Derrube as sentinelas', d: 'Duas levas de sentinelas aladas descem pelos quatro cantos.', dica: 'Traga todas para perto e acerte juntas.', m: 0, p: [[49, 36, 'Você chega aqui', 'go', 'd'], [36, 58, 'Sentinelas', 'mob'], [62, 58, 'Sentinelas', 'mob'], [36, 42, 'Sentinelas', 'mob'], [62, 42, 'Sentinelas', 'mob']] },
			{ t: 'Um astro de cada vez', fazer: 'Leve o chefe a 55%', boss: 1, d: 'Um círculo claro acende num dos três lugares e dura de 9 a 13 segundos. Fora dele, seu golpe não vale nada. Quem estiver fora quando ele apaga perde parte da vida.', dica: 'Vá ao círculo e espere: ela vem até você.', m: 0, p: [[41, 46, 'Sol', 'go'], [57, 46, 'Lua', 'go'], [49, 58, 'Estrela', 'go', 'u'], [49, 50, 'Astraea', 'boss']] },
			{ t: 'Quando todos se apagam', fazer: 'Derrote Astraea', boss: 1, d: 'Os astros continuam, e agora caem brasas de luz dentro e fora deles.', dica: 'O círculo claro é grande: dá para sair da brasa sem deixá-lo.', m: 0, p: [[41, 46, 'Sol', 'go'], [57, 46, 'Lua', 'go'], [49, 58, 'Estrela', 'go', 'u'], [49, 50, 'Astraea', 'boss']] }],
		nomes: { onda: 'Onda de luz' },
		chefes: new Map([[30971, { papel: 'A guardiã do caminho', fases: [55], resumo: 'Persegue você. Leve-a para dentro do astro aceso.', golpes: [
			['Astro aceso', 'Só de dentro dele o seu golpe conta. Fora quando apaga: 35%, 50% ou 65% da vida.', 'Chegue cedo e lute lá dentro.', 2],
			['Brasa de luz', 'Um círculo explode e tira 80% da vida máxima.', 'Dê um passo, sem sair do astro.', 2],
			['Lâmina e onda', 'De 6% a 20% da vida, conforme o grau.', 'Resistência a Holy, a Angel e a chefe reduz.', 1]] }]]),
	},
	91003: {
		frase: 'Um peregrino reza sozinho no meio do bosque. Mantenha-o vivo até o amanhecer.',
		mapas: [['dg_grove', 'Bosque suspenso', 200, 45, 45, 110]],
		historia: ['O último peregrino parou para rezar no lugar errado. Os mortos do bosque ouviram, e o bispo que os guia também.',
			'Só um Cardinal entra. O dano conta pouco aqui: o que vale é ninguém ficar para trás.'],
		etapas: [
			{ t: 'Os que não descansam', fazer: 'Proteja o peregrino', d: 'Mortos vêm pelas quatro pontes até o peregrino. Cada um que chega tira 1 da vida dele. Perto de você, ele recupera 1 a cada 8 a 12 segundos.', dica: 'Fique a até 5 células dele e derrube quem chegar mais perto.', m: 0, p: [[100, 98, 'Peregrino', 'go', 'd'], [100, 150, 'Mortos', 'mob'], [150, 98, 'Mortos', 'mob', 'u'], [100, 50, 'Mortos', 'mob'], [54, 98, 'Mortos', 'mob', 'u']] },
			{ t: 'O bispo vazio', fazer: 'Leve o chefe a 50%', boss: 1, d: 'Ele bate em você enquanto chama mais mortos para o peregrino.', dica: 'Os mortos primeiro, o bispo depois.', m: 0, p: [[100, 106, 'The Hollow Bishop', 'boss', 'u'], [100, 98, 'Peregrino', 'go', 'd']] },
			{ t: 'A noite inteira', fazer: 'Derrote o bispo', boss: 1, d: 'Vem também uma onda de trevas na sala toda, a cada 12 segundos.', dica: 'Cure-se antes da onda. O peregrino não sente a onda, só quem chega nele.', m: 0, p: [[100, 106, 'The Hollow Bishop', 'boss', 'u'], [100, 98, 'Peregrino', 'go', 'd']] }],
		nomes: { coracao: 'Peregrino', chegou: 'Um deles chegou ao peregrino!', ajudantes: 'Derrube os {n} mortos antes que cheguem ao peregrino', ajudante: 'Derrube o morto antes que chegue ao peregrino', onda: 'Onda de trevas' },
		chefes: new Map([[30972, { papel: 'O pastor dos mortos', fases: [50], resumo: 'Tem pouca vida. Quem perde esta luta perde pelo peregrino.', golpes: [
			['Chamado', 'Dois a quatro mortos correm até o peregrino.', 'Derrube antes que cheguem.', 2],
			['Brasa escura', 'Um círculo explode e tira 80% da vida máxima.', 'Saia antes de encher.', 2],
			['Golpe e onda', 'De 6% a 18% da vida, conforme o grau.', 'Resistência a Dark, a Demon e a chefe reduz.', 1]] }]]),
	},
	91004: {
		frase: 'Um livro que troca de página e de elemento. A magia certa dói em dobro; a errada, nada.',
		mapas: [['dg_clock', 'Salão das horas', 100, 5, 5, 90]],
		historia: ['A biblioteca guardou um livro que aprendeu a se defender. Cada página dele é um elemento, e ele nunca para na mesma.',
			'Só um Arch Mage entra: é preciso saber a resposta antes de a página virar.'],
		etapas: [
			{ t: 'Páginas soltas', fazer: 'Derrube as páginas', d: 'Duas levas de livros menores chegam pelos quatro lados.', dica: 'Magia em área resolve.', m: 0, p: [[50, 33, 'Você chega aqui', 'go', 'd'], [50, 72, 'Páginas', 'mob'], [72, 50, 'Páginas', 'mob', 'u'], [50, 28, 'Páginas', 'mob'], [28, 50, 'Páginas', 'mob', 'u']] },
			{ t: 'O livro vivo', fazer: 'Leve o chefe a 55%', boss: 1, d: 'O escudo dele troca de elemento a cada 11 a 15 segundos. O painel diz qual é e qual usar.', dica: 'Water pede Wind, Earth pede Fire, Fire pede Water, Wind pede Earth.', m: 0, p: [[50, 50, 'The Living Codex', 'boss']] },
			{ t: 'O último capítulo', fazer: 'Derrote o livro', boss: 1, d: 'As páginas continuam virando, com lanças que riscam a sala e uma onda a cada 12 segundos.', dica: 'Saia da faixa, confira o painel e só então conjure.', m: 0, p: [[50, 50, 'The Living Codex', 'boss']] }],
		nomes: { onda: 'Onda do tempo' },
		chefes: new Map([[30975, { papel: 'O livro que não se fecha', fases: [55], resumo: 'O elemento de defesa dele muda o tempo todo, sempre no nível 4.', golpes: [
			['Virar a página', 'O escudo troca entre Water, Earth, Fire e Wind.', 'Use o elemento que o painel mostra.', 2],
			['Lanças', 'Riscos que atravessam a sala e tiram 70%.', 'Saia da faixa antes de encher.', 2],
			['Golpe e onda', 'De 5% a 20% da vida, conforme o grau.', 'Resistência a chefe e a Formless reduz o golpe; a Ghost, a onda.', 1]] }]]),
	},
};
/** Situação para a lista e a ficha: state = o @dungui estado; nossas = o @dungui nossas ({ l, g, in }), ou null se ainda não veio. */
/** `p` = o módulo DungeonPremios (dias, baús e Provações); `lado` = o nível do personagem que está jogando. */
export function situacaoNossa(d, state, nossas, p = null) {
	const reqs = [], prova = !!d.prova, row = (prova ? nossas?.pv : nossas?.l)?.find(x => x[0] === d.id), gente = prova ? [['Você', state?.lv || 0]] : nossas?.g || [], low = gente.filter(x => x[1] < d.lv), on = !!p?.pr;
	const eu = !prova || !on || !!p.prova(d.id)?.[8], [hoje, semana, sobra] = on ? p.restam(d.id) : [0, 0, 0], fechada = on && !prova && !p.aberta(d.id);
	if (prova) reqs.push([eu ? 'ok' : 'bad', `Ser ${d.prova}`, 'solo: o grupo espera do lado de fora', 0]);
	reqs.push([low.length ? 'bad' : 'ok', `Nível ${d.lv} ou mais${prova ? '' : ', para todos'}`, low.length ? `falta para ${low.map(x => x[0]).join(', ')}` : prova ? `você está no ${state?.lv || '?'}` : `no grupo: ${gente.map(x => `${x[0]} ${x[1]}`).join(', ')}`, 0]);
	if (on && !prova) reqs.push([fechada ? 'warn' : 'ok', fechada ? `Fechada hoje: abre ${p.quando(d.id)}` : 'Aberta hoje', fechada ? 'um Dungeon Pass abre uma vez' : '', 0]);
	if (on) reqs.push([sobra ? 'ok' : 'info', sobra ? `${sobra} ${sobra > 1 ? 'baús' : 'baú'} para ganhar hoje` : 'Sem baú por agora: só treino', `${hoje} no dia e ${semana} na semana; só a vitória gasta`, 0]);
	if (!prova) reqs.push(['info', 'Vai o grupo inteiro', 'quem está sem client luta no Auto Caça', 0]);
	reqs.push(['info', 'Reviver é contado', prova ? 'do grau IV em diante, cair é perder' : 'levantar-se, por skill ou sozinho, gasta um do grupo', 0]);
	const out = (tone, label, why, ready = tone === 'ok') => ({ tone, label, why, ready, reqs });
	if (!nossas) return out('', '…', 'Lendo do servidor');
	if (!row) return out('bad', 'Desligada', nossas.off?.includes(d.id) ? 'Desligada em Configurar' : 'O servidor não carregou esta dungeon');
	if (nossas.in === d.id) return out('info', 'Você está dentro', prova ? 'Você está na Provação' : 'O grupo está na dungeon');
	if (state?.in) return out('warn', 'Outra aberta', 'Encerre a outra dungeon antes');
	if (!eu) return out('', 'Outra classe', `Só ${d.prova} entra`);
	if (low.length) return out('bad', `Nível ${d.lv}`, `${low[0][0]} ainda não tem o nível`);
	if (fechada) return out('warn', `Abre ${p.quando(d.id)}`, p.pr.passes ? `Fechada hoje. Entrar gasta 1 Dungeon Pass (você tem ${p.pr.passes})` : `Fechada hoje: abre ${p.quando(d.id)}. Um Dungeon Pass abre fora do dia`, p.pr.passes > 0);
	if (on && !sobra) return out('', 'Só treino', 'Os baús acabaram por agora. Dá para entrar e treinar, sem prêmio', true);
	return out('ok', on ? `${sobra} ${sobra > 1 ? 'baús' : 'baú'} hoje` : 'Pronta', prova ? 'Escolha o grau e entre' : 'Escolha a dificuldade e entre');
}
