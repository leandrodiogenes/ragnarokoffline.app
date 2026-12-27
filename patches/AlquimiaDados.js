/** Gerado por docs/cozinha/gerar.py. Não editar. Receitas próprias da Alquimia: o que cada item faz e quando usar. */
export const EFFECT = {
	59825: 'cura 3% do HP',
	59826: 'cura 3% do SP',
	717: 'a gema que Adoramus e outras habilidades gastam',
	59827: 'nenhum dano refletido volta em você por 60 min',
	59828: 'EXP de monstros +25% por 60 min',
	59829: 'imune a atordoar, congelar, sono e sangramento por 60 min',
	59830: 'caixas raras +25% por 60 min',
	59831: 'o golpe que mataria deixa com 30% do HP (1 vez a cada 3 min) por 60 min',
	59832: 'cura 6% do HP',
	59833: 'cura 6% do SP',
	59834: 'habilidades não gastam gema, custo de SP -10% por 60 min',
	59835: 'drops e prêmio de MVP +50% por 60 min',
	59836: 'nenhum dano refletido volta, dano recebido de chefes -10% por 60 min',
	59837: 'o golpe que mataria deixa com 50% do HP (1 vez a cada 60 s) por 60 min',
	59965: 'caixas raras +50%, drop de itens +50% por 60 min',
	59967: 'EXP de monstros +60% por 60 min',
	59838: 'cura 10% do HP e do SP',
	59839: 'drops e prêmio de MVP +100% por 60 min',
	59966: 'caixas raras +100%, drop de itens +100% por 60 min',
	59840: 'nenhum dano refletido volta, imune a atordoar, congelar, sono e sangramento, e o golpe que mataria deixa com 50% do HP (1 vez a cada 60 s) por 60 min',
	59841: 'EXP de monstros, drop de itens e caixas raras +100% por 60 min',
	59842: 'cura 25% do HP e do SP',
	59843: 'EXP de monstros +100%, drop e caixas raras +150%, drops e prêmio de MVP +100%, habilidades sem gastar gema por 60 min',
};
export const HINT = {
	59825: 'No lugar da White e da Condensed White: cresce com o seu HP.',
	59826: 'No lugar da Blue Potion: cresce com o seu SP.',
	717: 'Para aproveitar as Red e Yellow Gemstone paradas na Kafra.',
	59827: 'Contra quem devolve o golpe, como o Randel (Reflect Shield).',
	59828: 'Personagem subindo de nível.',
	59829: 'Quem morre parado: mago e curador em mapa difícil.',
	59830: 'Caçada longa: T6, Arsenal, Relicário, visuais e shadow.',
	59831: 'Quem morre de um golpe só.',
	59832: 'A poção de HP do dia a dia.',
	59833: 'A poção de SP do dia a dia.',
	59834: 'Quem gasta Blue Gemstone o tempo todo, como na Adoramus.',
	59835: 'Antes de uma rodada de MVP.',
	59836: 'Laboratórios de Lighthalzen e MVP.',
	59837: 'Personagem frágil em mapa difícil.',
	59965: 'Caçada longa atrás de caixa e de material.',
	59967: 'Personagem subindo de nível.',
	59838: 'HP e SP com uma poção só.',
	59839: 'Antes de uma rodada de MVP.',
	59966: 'Caçada longa atrás de caixa e de material.',
	59840: 'Junta os três revestimentos.',
	59841: 'Serve a qualquer caçada. Também vai no Valhalla Banquet.',
	59842: 'Reserva para a emergência, no lugar da Yggdrasil Berry.',
	59843: 'A obra-prima: uma por dia.',
};
/** Reagentes próprios da Alquimia e os mapas de cada um, para o guia. */
export const REAGENTS = [[59817, ['lhz_dun02', 'lhz_dun03', 'lhz_dun04']], [59818, ['ra_san04', 'ra_san05']], [59819, ['c_tower2_', 'c_tower3_']], [59820, ['moc_fild21', 'moc_fild22']], [59821, ['ecl_fild01', 'spl_fild02']], [59822, ['mag_dun02', 'mag_dun03']], [59823, ['odin_tem02', 'odin_tem03']], [59824, ['ba_lib', 'ba_pw01']]];
/** Poções de cura próprias, com recarga comum: o Auto Caça as bebe pela lista de HP e SP. */
export const CURES = new Set([59825, 59826, 59832, 59833, 59838, 59842]);
/** Reagentes raros (1 em 400 abates), que a falha não gasta. */
export const RARE = new Set([59817, 59818, 59819, 59820, 59821, 59822, 59823, 59824, 59940, 59941, 59942, 59943, 59944, 59945, 59946, 59947, 59948, 59949]);
