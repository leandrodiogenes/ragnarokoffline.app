/**
 * Fichas do Guia de Classe (épico 46, #608/#609): uma por linha de classe. A janela e o widget (GuiaClasse.js) não sabem nada
 * de classe: tudo o que muda por classe está aqui. Ficha nova = um objeto novo em FICHAS (ver docs/classes/README.md).
 *
 * Campos:
 *   classes  { chave: { nome, jobs: [ids do JobConst] } }  quem a ficha cobre (Session.Entity._job)
 *   abas     nomes das abas da janela Habilidades, da 1ª à última classe (só para o texto "Aprendiz/1ª/2ª...")
 *   icone    { chave: skill } ícone do widget e do título
 *   paineis  { chave: [painéis do widget] }  peças em GuiaClasse.js (PAINEIS): 'cadeias', 'postura', 'astros', 'missao'
 *   extras   [{ id, nome, classes: [chaves], blocos }]  abas a mais no guia
 *   como     { chave: { nota, cards: [[título, [itens]]] } }
 *   skills   { chave: [[skill, "pede"]] }  o "o que faz" vem da descrição do jogo (tooltip)
 *   rotacao  { chave: [[título, passos, nota?]] }  passo = skill, '!skill' (destaque), '→' '+' '/' '↻' ou '#texto'
 *   bot      { chave: { sugere: [linhas], faz: [linhas] } }
 * Nos textos, {SKILL_CONST} vira ícone + nome com tooltip e clique que abre a Habilidades na skill.
 */
import SK from 'DB/Skills/SkillConst.js';

export const FICHAS = {
	taekwon: {
		classes: {
			tk: { nome: 'Taekwon', jobs: [4046, 4225] },
			sg: { nome: 'Star Gladiator', jobs: [4047, 4048, 4226, 4238] },
			se: { nome: 'Star Emperor', jobs: [4239, 4241, 4243, 4244, 4245, 4247] },
			ske: { nome: 'Sky Emperor', jobs: [4302, 4309, 4316] },
		},
		icone: { tk: SK.TK_SEVENWIND, sg: SK.SG_SUN_ANGER, se: SK.SJ_UNIVERSESTANCE, ske: SK.SKE_ENCHANTING_SKY },
		paineis: { ske: ['cadeias', 'astros'], se: ['postura', 'astros'], sg: ['astros'], tk: ['postura', 'missao'] },
		extras: [{
			id: 'astros', nome: 'Astros e passivas', classes: ['sg', 'se', 'ske'], blocos: [
				['Dia do astro', ['Não é o dia da semana: Sol e Lua se alternam <b>todo dia</b> e a Estrela vem <b>a cada 5 dias</b>, junto com um deles. Vira à meia-noite.',
					'O dia vale para o {SG_SUN_COMFORT} e o {SG_SUN_BLESS}. Anger, Warmth e Knowledge valem todo dia.']],
				['Passivas', ['{SG_SUN_ANGER}: até <b>+75%</b> de dano contra o monstro odiado (Hatred), todo dia. Fórmula: (nível + DEX + LUK) ÷ 3, máximo 75%.',
					'{SG_SUN_BLESS}: EXP extra contra o odiado, no dia do astro.',
					'{SG_SUN_COMFORT}: DEF/FLEE/ASPD no mapa registrado (Feeling), no dia do astro.',
					'{SG_SUN_WARM}: bate em quem encosta, no mapa registrado.', '{SG_KNOWLEDGE}: mais peso no mapa registrado.']],
				['Hatred (monstro)', ['Sol: monstro <b>pequeno</b>. Lua: <b>médio</b> com 6.000+ HP. Estrela: <b>grande</b> com 20.000+ HP.',
					'Grava a espécie. {SJ_DOCUMENT} apaga: Nv 1 os mapas, Nv 2 os monstros, Nv 3 os dois (60 SP, recarga 60 s).',
					'Trocar é barato: o Auto Caça pode trocar o Hatred a cada mapa (opção na aba Ataque).']],
			],
		}],
		como: {
			ske: {
				nota: 'O Sky Emperor luta com <b>duas correntes</b>, a do <b>Sol</b> e a da <b>Lua</b>. Uma skill <b>abre</b> a corrente ({SKE_RISING_SUN}, {SKE_RISING_MOON}) e outra <b>fecha</b> com o dano grande. O {SKE_ENCHANTING_SKY} abre tudo de uma vez por um tempo.',
				cards: [
					['De onde vem o dano', ['<b>POW</b>: +5% no multiplicador das skills SKE por ponto.', '{SG_SUN_ANGER}: até <b>+75%</b> contra o monstro odiado.',
						'{SJ_SUNSTANCE}: +5% de ATK (melhor que a Universe, que só dá +5 nos atributos). As Lights do Star Emperor não valem para as skills de 4ª.',
						'Noon e Sunset só <b>critam</b> com o status certo ou o Enchanting Sky.']],
					['AP', ['Noon, Sunset, Midnight, Dawn, Star Burst e Star Cannon <b>dão +3 AP</b>; Sky Sun e Sky Moon, +2.',
						'{SKE_ENCHANTING_SKY} gasta 120 AP + 100 SP: guarde AP para ele.', '{SKE_ALL_IN_THE_SKY} gasta 70 AP e, no seu nível, rende menos que os finalizadores.']],
					['O que não serve mais', ['As skills de 4ª não pedem postura, Feeling nem Hatred. Só as <b>passivas</b> do Star Gladiator continuam (Anger, Blessing, Comfort, Warmth, Knowledge).',
						'{SJ_PURIFY} não faz nada neste servidor.']],
				],
			},
			se: {
				nota: 'O Star Emperor escolhe <b>uma postura</b> (Sol, Lua, Estrela ou {SJ_UNIVERSESTANCE}) e usa os chutes daquela postura. As posturas se desligam umas às outras.',
				cards: [
					['Posturas', ['{SJ_SUNSTANCE}: ATK e chutes do Sol.', '{SJ_LUNARSTANCE}: MaxHP e chutes da Lua.', '{SJ_STARSTANCE}: ASPD.', '{SJ_UNIVERSESTANCE}: conta como as três.']],
					['Combos', ['{SJ_PROMINENCEKICK} abre o {SJ_SOLARBURST}.', '{SJ_NEWMOONKICK} abre o {SJ_FULLMOONKICK}, mas deixa você invisível: monstros não te agridem.']],
				],
			},
			sg: {
				nota: 'O Star Gladiator registra <b>mapas</b> ({SG_FEEL}) e <b>monstros</b> ({SG_HATE}) para ligar as passivas. Veja a aba Astros e passivas.',
				cards: [['Começo', ['Registre o mapa onde você mais caça para o Warmth e o Comfort.', 'Registre o monstro que você mais caça para o Anger.']]],
			},
			tk: {
				nota: 'O Taekwon encadeia <b>chutes</b> com as posturas Ready: com a postura ligada, o ataque básico às vezes abre a janela do chute.',
				cards: [['Chutes', ['{TK_STORMKICK} (Ready Storm), {TK_DOWNKICK}, {TK_TURNKICK} e {TK_COUNTER}.', '{TK_SEVENWIND} dá elemento à arma.', '{TK_MISSION}: monstro alvo para o ranking.']]],
			},
		},
		skills: {
			ske: [[SK.SKE_RISING_SUN, 'nada (abre o Sol)'], [SK.SKE_NOON_BLAST, 'Rising ou Noon Sun, ou Enchanting Sky'], [SK.SKE_SUNSET_BLAST, 'Sunset ou Noon Sun, ou Enchanting Sky'],
				[SK.SKE_RISING_MOON, 'nada (abre a Lua)'], [SK.SKE_MIDNIGHT_KICK, 'Rising ou Midnight Moon, ou Enchanting Sky'], [SK.SKE_DAWN_BREAK, 'Dawn ou Midnight Moon, ou Enchanting Sky'],
				[SK.SKE_ENCHANTING_SKY, '120 AP + 100 SP'], [SK.SKE_SKY_SUN, 'Enchanting Sky ativo'], [SK.SKE_SKY_MOON, 'Enchanting Sky ativo'], [SK.SKE_STAR_LIGHT_KICK, 'Enchanting Sky ativo'],
				[SK.SKE_TWINKLING_GALAXY, 'nada'], [SK.SKE_STAR_BURST, 'você dentro do seu Galaxy'], [SK.SKE_STAR_CANNON, 'você dentro do seu Galaxy'], [SK.SKE_ALL_IN_THE_SKY, '70 AP'],
				[SK.SJ_DOCUMENT, '60 SP']],
			se: [[SK.SJ_SUNSTANCE, 'nada'], [SK.SJ_LUNARSTANCE, 'nada'], [SK.SJ_UNIVERSESTANCE, 'as 3 posturas'], [SK.SJ_PROMINENCEKICK, 'Sun Stance'], [SK.SJ_SOLARBURST, 'depois do Prominence Kick'],
				[SK.SJ_NEWMOONKICK, 'Lunar Stance'], [SK.SJ_FULLMOONKICK, 'depois do New Moon Kick'], [SK.SJ_FLASHKICK, 'Star Stance'], [SK.SJ_DOCUMENT, '60 SP']],
			sg: [[SK.SG_FEEL, 'estar no mapa'], [SK.SG_HATE, 'monstro do tamanho certo'], [SK.SG_SUN_ANGER, 'passiva'], [SK.SG_SUN_WARM, 'passiva'], [SK.SG_SUN_COMFORT, 'mapa + dia do astro']],
			tk: [[SK.TK_STORMKICK, 'Ready Storm'], [SK.TK_DOWNKICK, 'Ready Down'], [SK.TK_TURNKICK, 'Ready Turn'], [SK.TK_COUNTER, 'Ready Counter'], [SK.TK_RUN, 'nada']],
		},
		rotacao: {
			ske: [
				['Sem Enchanting Sky (juntando AP)', [SK.SKE_RISING_SUN, '→', SK.SKE_NOON_BLAST, '→', SK.SKE_RISING_MOON, '→', SK.SKE_MIDNIGHT_KICK, '↻', '#+3 AP por finalizador']],
				['Com 120 AP', ['!' + SK.SKE_ENCHANTING_SKY, '→', SK.SKE_NOON_BLAST, '+', SK.SKE_MIDNIGHT_KICK, '+', SK.SKE_SKY_SUN, '↻', '#sem abrir até acabar'],
					'Ao começar, o Enchanting Sky encerra os status do Sol e da Lua. Dura 90 s por nível, recarga de 60 s.'],
				['Muitos monstros', [SK.SKE_TWINKLING_GALAXY, '→', SK.SKE_STAR_BURST, '/', SK.SKE_STAR_CANNON, '#só com você dentro do seu Galaxy (dura 3,5 s)']],
			],
			se: [['Postura Universe', [SK.SJ_UNIVERSESTANCE, '→', SK.SJ_PROMINENCEKICK, '→', SK.SJ_SOLARBURST, '↻']]],
			sg: [['Antes de caçar', [SK.SG_FEEL, '→', SK.SG_HATE, '#registre o mapa e o monstro']]],
			tk: [['Chutes', [SK.TK_STORMKICK, '/', SK.TK_DOWNKICK, '/', SK.TK_TURNKICK, '/', SK.TK_COUNTER, '#na janela do ataque básico']]],
		},
		bot: {
			ske: {
				sugere: ['<b>Ataque:</b> {SKE_NOON_BLAST} e {SKE_MIDNIGHT_KICK}, os de mais dano por SP (o Rising sai sozinho antes).',
					'<b>Suporte:</b> {SKE_ENCHANTING_SKY} (sempre, não só em chefe), {SJ_SUNSTANCE}, {TK_SEVENWIND} e os Comforts.',
					'Fora: {SKE_STAR_BURST} (apaga o seu Galaxy), {SKE_ALL_IN_THE_SKY} (rende menos que o Noon), {TK_RUN} e as Lights.'],
				faz: ['Finalizador sem a corrente aberta: lança o {SKE_RISING_SUN} ou o {SKE_RISING_MOON} antes.',
					'{SKE_ENCHANTING_SKY} assim que juntar 120 AP.', '{SKE_ALL_IN_THE_SKY} só com 190 AP ou mais, para não atrasar o Enchanting Sky.',
					'{SKE_STAR_BURST} e {SKE_STAR_CANNON}: lança o {SKE_TWINKLING_GALAXY} antes.',
					'Com a opção <b>Trocar o Hatred pelos alvos do mapa</b>: usa o {SJ_DOCUMENT} Nv 2 e registra o {SG_HATE} nos monstros que você caça ali.',
					'Com a opção <b>Trocar também o Feeling</b>: põe os 3 astros ({SG_FEEL}) no mapa onde caça (Document Nv 1, ou Nv 3 junto com o Hatred).'],
			},
			se: {
				sugere: ['<b>Suporte:</b> só uma postura: {SJ_UNIVERSESTANCE} se você tem, senão {SJ_SUNSTANCE}.', '{TK_RUN} fica de fora: só manual.'],
				faz: ['{SJ_SOLARBURST}: lança o {SJ_PROMINENCEKICK} antes.', '{SJ_FULLMOONKICK}: lança o {SJ_NEWMOONKICK} antes.'],
			},
			sg: { sugere: ['Passivas não entram no bot.'], faz: ['{SG_SUN_COMFORT} só no mapa registrado e no dia do astro.', 'Prefere os monstros odiados quando há escolha.'] },
			tk: { sugere: ['Uma postura Ready fica sempre ligada.'], faz: ['Chute só na janela que o ataque básico abre.'] },
		},
	},
};

/** Ficha e chave de classe do personagem (job do JobConst). */
export function fichaDoJob(job) {
	for (const ficha of Object.values(FICHAS))
		for (const [key, c] of Object.entries(ficha.classes))
			if (c.jobs.includes(job)) return { ficha, key };
	return null;
}
