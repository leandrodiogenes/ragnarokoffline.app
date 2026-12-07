/**
 * Como conseguir os materiais da Forja: NPCs e trocas, conferidos em vendor/rathena/npc/re/merchants
 * (refine.txt, barters/refine.yml) e no mod eden-rework-2021. Monstros e drops de mapa vêm do servidor (@forgeui src).
 */
const SMELTERS = 'Dietrich em Prontera (prt_in 63,69), Hakhim em Payon (137,178), Abdula em Morroc (morocc_in 72,32), Xenophon em Alberta (alberta_in 21,63), Delight em Juno (yuno_in01 164,27), Matestein em Einbroch (ein_in01 18,82) ou Fruel em Lighthalzen (lhz_in02 281,24)';
export const SMELTER_NOTE = `Vendedor de minérios: ${SMELTERS}.`;

const buy = zeny => ({ menu: 'View basic smelting ores', zeny, items: [] });
const advanced = (items, zeny = 0) => ({ menu: 'View advanced smelting ores', zeny, items });
const ether = (dust, ore, zeny) => ({ menu: 'View Ether smelting ores', zeny, items: [[1000322, dust], [ore, 1]] });
const EDEN = { where: 'Dus the Smith, no mercado do Eden (paramk 53,104)', zeny: 80000, items: [] };

/** item -> trocas e lojas; `where` ausente = vendedor de minérios. items: [id, quantidade]. */
export const WAYS = {
	1010: [buy(200)],                                                        // Phracon
	1011: [buy(1000)],                                                       // Emveretarcon
	984: [advanced([[756, 5]]), EDEN],                                       // Oridecon
	985: [advanced([[757, 5]]), EDEN],                                       // Elunium
	6224: [advanced([[984, 3]], 50000)],                                     // Bradium
	6223: [advanced([[985, 3]], 50000), advanced([[6090, 1]], 50000)],       // Carnium
	1000332: [ether(1, 984, 10000)],                                         // Etherdeocon
	1000331: [ether(1, 985, 10000)],                                         // Ethernium
	1000368: [ether(3, 6224, 50000)],                                        // Etel Bradium
	1000370: [ether(3, 6223, 50000)]                                         // Etel Carnium
};
