/**
 * As dungeons próprias (épico 86, #1415): a ficha de cada uma, no formato do DungeonDados.js, e o guia, no do DungeonGuias.js.
 * As etapas são as do servidor, na mesma ordem (dungeon_proprias.hpp; test-dungeons.mjs confere): `fazer` é o objetivo que o painel da luta mostra.
 * vida (bilhões), reviver e tempo (minutos) por dificuldade também são os do servidor, para a ficha abrir antes de ele responder.
 */
export const DIFS = ['Normal', 'Difícil', 'Pesadelo'];
export const NOSSAS = [
	{ id: 90001, n: 'Ashen Throne', k: 'n', lv: 250, e: ['demonspace', 76, 53, ''], t: 1500, maps: ['demonspace'], vida: [110, 180, 260], reviver: [3, 3, 1], tempo: [15, 20, 25],
		b: [[30901, 'Umbral Ifrit', 260, 110e9, 100, 7, 4, 6, 2, 0], [30902, 'Ember Guardian', 255, 1.32e9, 100, 3, 3, 0, 2, 0], [30903, 'Frost Guardian', 255, 1.32e9, 100, 1, 3, 0, 2, 0],
			[30904, 'Gale Guardian', 255, 1.32e9, 100, 4, 3, 0, 2, 0], [30905, 'Stone Guardian', 255, 1.32e9, 100, 2, 3, 0, 2, 0]] },
];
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
			{ t: 'Umbral Ifrit acorda', fazer: 'Leve o chefe a 75%', boss: 1, d: 'Ele marca círculos no chão que explodem quando enchem. A vida dele para em 75%, por mais que você bata.', dica: 'O círculo tira 80% da sua vida máxima. Dois seguidos matam. O grupo no Auto Caça sai sozinho.', m: 0, p: [[76, 64, 'Umbral Ifrit', 'boss']] },
			{ t: 'Os quatro guardiões', fazer: 'Derrube o guardião marcado', boss: 1, d: 'O chefe fica imune. Derrube os guardiões um a um: só o marcado no chão toma dano. No Normal a ordem é a do mapa; no Difícil e no Pesadelo ela é sorteada.', dica: 'O grupo vai atrás de você: ande até o guardião marcado. Se o tempo acabar, a sala explode e todos voltam.', m: 0, p: [[76, 76, '1 Ember', 'mob', 'u'], [87, 64, '2 Frost', 'mob', 'd'], [76, 52, '3 Gale', 'mob', 'd'], [65, 64, '4 Stone', 'mob', 'd']] },
			{ t: 'Chuva de cinzas', fazer: 'Leve o chefe a 50%', boss: 1, d: 'Três círculos caem de uma vez, e Ash Wraiths correm dos cantos até o chefe.', dica: 'Ash Wraith que encosta nele cura de 1% a 2% da vida, conforme a dificuldade. O anel amarelo no chão mostra onde cada um está.', m: 0, p: [[76, 64, 'Umbral Ifrit', 'boss'], [58, 82, 'Ash Wraith', 'mob'], [94, 82, 'Ash Wraith', 'mob'], [58, 46, 'Ash Wraith', 'mob'], [94, 46, 'Ash Wraith', 'mob']] },
			{ t: 'Eclipse', fazer: 'Quebre o escudo ou entre no círculo claro', boss: 1, d: 'Ele se cobre com um escudo e prepara um golpe que mata quem estiver na sala.', dica: 'Você tem 20 segundos. Se o escudo não vai quebrar a tempo, corra para o círculo claro. O grupo corre sozinho no fim.', m: 0, p: [[92, 80, 'Círculo claro', 'go', 'u'], [76, 64, 'Umbral Ifrit', 'boss', 'd']] },
			{ t: 'Último fôlego', fazer: 'Derrote o Umbral Ifrit', boss: 1, d: 'De 50% ao fim, sem mais paradas. Além dos círculos e dos Ash Wraiths, vem a coroa de fogo: um círculo grande em volta dele e, logo depois, tudo em volta.', dica: 'Coroa: saia de perto e volte para o miolo. Ash Wraith vivo desfaz o seu dano.', m: 0, p: [[76, 64, 'Umbral Ifrit', 'boss']] }],
		chefes: new Map([
			[30901, { papel: 'Chefe', fases: [75, 50], resumo: 'A vida para em 75% e em 50% até você resolver a mecânica. Os golpes tiram parte da vida máxima, então defesa alta não salva quem fica parado.', golpes: [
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
};
/** Situação para a lista e a ficha: state = o @dungui estado; nossas = o @dungui nossas ({ l, g, in }), ou null se ainda não veio. */
export function situacaoNossa(d, state, nossas) {
	const reqs = [], row = nossas?.l.find(x => x[0] === d.id), low = (nossas?.g || []).filter(x => x[1] < d.lv);
	reqs.push([low.length ? 'bad' : 'ok', `Nível ${d.lv} ou mais, para todos`, low.length ? `falta para ${low.map(x => x[0]).join(', ')}` : `no grupo: ${(nossas?.g || []).map(x => `${x[0]} ${x[1]}`).join(', ')}`, 0]);
	reqs.push(['info', 'Vai o grupo inteiro', 'quem está sem client luta no Auto Caça', 0], ['info', 'Reviver é contado', 'levantar-se, por skill ou sozinho, gasta um do grupo', 0], ['info', 'Sem prêmio por enquanto', 'dá para entrar quantas vezes quiser', 0]);
	const out = (tone, label, why) => ({ tone, label, why, ready: tone === 'ok', reqs });
	if (!nossas) return out('', '…', 'Lendo do servidor');
	if (!row) return out('bad', 'Desligada', 'O servidor não carregou esta dungeon');
	if (nossas.in === d.id) return out('info', 'Você está dentro', 'O grupo está na dungeon');
	if (state?.in) return out('warn', 'Outra aberta', 'Encerre a outra dungeon antes');
	if (low.length) return out('bad', `Nível ${d.lv}`, `${low[0][0]} ainda não tem o nível`);
	return out('ok', 'Pronta', 'Escolha a dificuldade e entre');
}
