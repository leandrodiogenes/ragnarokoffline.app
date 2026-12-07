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
	['Dus the Smith', 'Mercado do Eden', 'paramk 53,104', 'eden'],
	['Suribell', 'Mercado do Eden', 'paramk 34,184', 'grade'],
	['Sratos', 'Grade Market', 'grademk 34,184', 'grade'],
	['Jeweler', 'Morroc', 'morocc 154,55', 'jewel'],
	['Jeweler', 'Lighthalzen', 'lhz_in02 105,21', 'jewel']
];
export const GROUPS = { ore: 'No vendedor de minérios', eden: 'No mercado do Eden', grade: 'No NPC de grade', jewel: 'Na joalheria' };

const buy = zeny => ({ menu: 'View basic smelting ores', zeny, items: [] });
const advanced = (items, zeny = 0) => ({ menu: 'View advanced smelting ores', zeny, items });
const ether = (dust, ore, zeny) => ({ menu: 'View Ether smelting ores', zeny, items: [[1000322, dust], [ore, 1]] });
const etel = (zeny, ...items) => ({ group: 'grade', menu: 'Exchange Etel items', zeny, items });
const jewel = zeny => ({ group: 'jewel', zeny, items: [] });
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
	1000370: [ether(3, 6223, 50000)],                                        // Etel Carnium
	// Grade (barters/enchantgrade.yml)
	1000323: [etel(100000, [1000322, 5])],                                   // Etel Stone
	1000325: [etel(100000, [1000323, 3], [720, 1])],                         // Etel Skyblue Jewel (D)
	1000326: [etel(200000, [1000323, 6], [728, 1])],                         // Etel Topaz (C)
	1000327: [etel(300000, [1000323, 10], [719, 1])],                        // Etel Violet Jewel (B)
	1000328: [etel(500000, [1000323, 15], [1000321, 1])],                    // Etel Amber (A)
	720: [jewel(6000)], 728: [jewel(4500)], 719: [jewel(6000)], 1000321: [jewel(45000)]
};
