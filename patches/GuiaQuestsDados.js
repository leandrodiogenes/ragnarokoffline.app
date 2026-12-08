/**
 * Guia de Quests: episódios, passos e passagens. Sem imports do client: scripts/midgard/test-guia.mjs roda isto no Node.
 * Cada passo foi lido do script do servidor (npc/quests/quests_13_1.txt e npc/re/quests/quests_16_1.txt).
 *
 * Passo: { at: valor da variável da história em que ele é o atual, title, text, map, x, y,
 *          need: [item, quantidade, dica, mapa e monstros para o Auto Caça], list: [[nome, x, y, feito(estado)]], inst: aviso da instância }
 * Estado (servidor, quest_guide.hpp): { lv, vars, quests: Map(id -> 0|1|2) }.
 */
const step = (at, title, text, map, x, y, extra) => ({ at, title, text, map, x, y, ...extra });
const done = (s, id) => s.quests.get(id) === 2, v = (s, name) => s.vars[name] || 0;

const CASTLE = { map: 'prontera', x: 156, y: 327, name: 'o portão do castelo' };
/** Mapa que não aceita teleporte -> de onde seguir a pé. */
export const NEAR = {
	prt_cas: CASTLE, prt_cas_q: CASTLE, prt_lib: CASTLE, prt_lib_q: CASTLE, prt_q: CASTLE, prt_pri00: CASTLE,
	moc_fild22b: { map: 'moc_fild20', x: 349, y: 179, name: 'o Rift Guard, em moc_fild20' }
};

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
	step(8, 'Participe do ritual', 'Fale com Nillem para criar a instância e entre pelo portal ao lado dele, em 88,90.', L, 91, 85, { inst: 'Precisa de um grupo com você como líder. Pode ser só você.' }),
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
	step(19, 'Derrote Bijou', 'Fale com Nillem para conectar e entre pelo portal que aparece.', 'prt_lib_q', 91, 85, { inst: 'Instância com o MVP Bijou, nível 115. Precisa de um grupo com você como líder.' }),
	step(20, 'Fale com Nillem', 'Ele quer ver a cidade lá fora.', 'prt_lib_q', 91, 85),
	step(21, 'Encontre Nillem na Prontera do passado', 'Saia da biblioteca pela porta marcada.', 'prt_q', 157, 334),
	step(22, 'Conte tudo a Kronecker', 'Ele está na biblioteca do presente. Se não aparecer, fale antes com Nillem.', L, 80, 79),
	step(23, 'Fale com Friedrich Heine', 'Fim do episódio. Ele também libera Bijou para repetir todo dia.', Q, 21, 83)
];

/** skip: preço, em milhões de zeny, do ticket da Valkyrie (mod standart-npc) que pula a história. */
export const EPISODES = [
	{ id: 'new', name: 'Novo Mundo', info: 'Nível 70. Libera o 16.1', level: 70, steps: NEW_WORLD, at: s => v(s, 'ep13_ryu'), done: s => v(s, 'ep13_ryu') >= 100 || v(s, 'ep13_start') >= 100 },
	{ id: '16.1', name: '16.1 Banquete Real', info: 'Nível 100. MVP Bijou', level: 100, skip: 4, steps: ROYAL, at: s => v(s, 'ep16_royal'), done: s => v(s, 'ep16_royal') >= 24 },
	{ id: '16.2', name: '16.2 Terra Gloria', info: 'MVPs Ebel e Pet Child', skip: 4, done: s => v(s, 'terra_gloria_main') >= 25 },
	{ id: '17.1', name: '17.1 Illusion', info: 'MVPs Miguel e EL1-A17T', skip: 5, done: s => done(s, 16360) && done(s, 11603) },
	{ id: '17.2', name: '17.2 Legado do Sábio', info: 'MVPs Red Pepper e Sweety', skip: 5, done: s => v(s, 'ep17_2_main') >= 36 },
	{ id: '18', name: '18 Direction of Prayer', info: 'MVPs Schulang e Freyja', skip: 6, done: s => v(s, 'ep18_main') >= 57 },
	{ id: '19', name: '19 Issgard', info: 'Nível 200. MVP Juncea', level: 200, skip: 7, done: s => v(s, 'ep19_main') >= 100 }
];
export const VALKYRIE = { map: P, x: 128, y: 193 };
/** Objetivos: até qual episódio (inclusive) e o que fazer depois. */
export const GOALS = [
	{ id: 'bijou', name: 'Enfrentar a Bijou', until: 1, after: 'Fale com Friedrich Heine no castelo, uma vez por dia, e depois com Nillem.' },
	{ id: 'ebel', name: 'Enfrentar Heart Hunter Ebel', until: 2, after: 'Fale com Julian, em ein_fild04 281,337.', go: ['ein_fild04', 281, 337] },
	{ id: 'miguel', name: 'Enfrentar o Miguel', until: 3, after: 'Fale com Est, em sp_cor 163,56, e entre em grupo. Depois repita com o Operation Officer, ao lado.', go: ['sp_cor', 163, 56] }
];

/** Episódio e passo atuais: o primeiro não concluído. step -1 = passos ainda não montados; episode -1 = tudo feito. */
export function current(state) {
	const episode = EPISODES.findIndex(e => !e.done(state));
	if (episode < 0) return { episode, step: -1 };
	const { steps, at } = EPISODES[episode];
	if (!steps) return { episode, step: -1 };
	const value = at(state), found = steps.findIndex(s => s.at >= value);
	return { episode, step: found < 0 ? steps.length - 1 : found };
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
