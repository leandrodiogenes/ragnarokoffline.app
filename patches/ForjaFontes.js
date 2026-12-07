/**
 * Como conseguir os materiais da Forja: NPCs e trocas, conferidos em vendor/rathena/npc/re/merchants
 * (refine.txt, barters/refine.yml) e no mod eden-rework-2021. Monstros e drops de mapa vêm do servidor (@forgeui src).
 */
/** [nome, lugar, coordenada, grupo]. O índice vai no "@forgeui npc": mesma ordem do SELLERS em forge.cpp. */
export const SELLERS = [
	['Dietrich', 'Prontera, ferreiro', 'prt_in 63,69', 'ore'],
	['Hakhim', 'Payon', 'payon 137,178', 'ore'],
	['Abdula', 'Morroc, ferreiro', 'morocc_in 72,32', 'ore'],
	['Xenophon', 'Alberta, ferreiro', 'alberta_in 21,63', 'ore'],
	['Delight', 'Juno, ferreiro', 'yuno_in01 164,27', 'ore'],
	['Matestein', 'Einbroch, ferreiro', 'ein_in01 18,82', 'ore'],
	['Fruel', 'Lighthalzen, ferreiro', 'lhz_in02 281,24', 'ore'],
	['Dus the Smith', 'Mercado do Eden', 'paramk 53,104', 'eden']
];

const buy = zeny => ({ menu: 'View basic smelting ores', zeny, items: [] });
const advanced = (items, zeny = 0) => ({ menu: 'View advanced smelting ores', zeny, items });
const ether = (dust, ore, zeny) => ({ menu: 'View Ether smelting ores', zeny, items: [[1000322, dust], [ore, 1]] });
const EDEN = { group: 'eden', zeny: 80000, items: [] };

/** item -> trocas e lojas; `group` = vendedores em SELLERS (ausente: 'ore'). items: [id, quantidade]. */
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
