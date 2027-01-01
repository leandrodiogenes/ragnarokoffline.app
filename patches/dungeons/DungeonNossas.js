/**
 * As dungeons próprias (épico 86, #1415): a ficha de cada uma, no formato do DungeonDados.js, e o guia, no do DungeonGuias.js.
 * As etapas são as do servidor, na mesma ordem (dungeon_proprias.hpp; test-dungeons.mjs confere): `fazer` é o objetivo que o painel da luta mostra.
 * vida (bilhões), reviver e tempo (minutos) por dificuldade também são os do servidor, para a ficha abrir antes de ele responder.
 */
export const DIFS = ['Normal', 'Difícil', 'Pesadelo'];
/** O Abismo (#1828): a dificuldade 11 a 20 do servidor. */
export const ROMANOS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
export const nomeDif = k => (k > 10 ? `Abismo ${ROMANOS[k - 11]}` : DIFS[k] || '');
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
	// as dez de 29/12 (#1648 a #1657). partes: milésimos da vida de cada chefe, quando são vários
	{ id: 90008, n: "The Last Lantern", k: 'n', lv: 250, e: ['dg_lantern', 105, 36, ''], t: 1680, maps: ['dg_lantern'], vida: [105, 170, 245], reviver: [3, 3, 1], tempo: [18, 23, 28],
		b: [[30800, "Nihil, the Unlit King", 262, 105e9, 100, 7, 4, 1, 2, 0], [30804, "Shade of the King", 255, 3.15e9, 100, 7, 3, 6, 1, 0]] },
	{ id: 90009, n: "Nine Masks", k: 'n', lv: 250, e: ['dg_nine', 39, 34, ''], t: 1680, maps: ['dg_nine'], vida: [115, 185, 265], reviver: [4, 3, 1], tempo: [18, 23, 28], partes: [70, 75, 75, 85, 80, 85, 80, 80, 370],
		b: [[30810, "Rakshar, of Fury", 258, 8.05e9, 100, 3, 2, 2, 1, 0], [30811, "Velmont, of Greed", 258, 8.625e9, 100, 7, 2, 1, 1, 0], [30812, "Aracne, of Patience", 258, 8.625e9, 100, 5, 2, 4, 2, 0], [30813, "Varg, of Hunger", 258, 9.775e9, 100, 2, 2, 2, 2, 0], [30814, "Hera, of Vanity", 258, 9.2e9, 100, 6, 2, 6, 1, 0], [30815, "Jester, of Lies", 258, 9.775e9, 100, 8, 2, 7, 2, 0], [30816, "Lilith, of Grief", 258, 9.2e9, 100, 7, 2, 6, 1, 0], [30817, "Gloam, of Sloth", 258, 9.2e9, 100, 8, 2, 6, 2, 0], [30818, "The Nameless", 262, 42.55e9, 100, 3, 3, 4, 2, 0]] },
	{ id: 90010, n: "The Hollow Vein", k: 'n', lv: 250, e: ['dg_vein', 124, 21, ''], t: 1680, maps: ['dg_vein'], vida: [105, 170, 245], reviver: [3, 3, 1], tempo: [18, 23, 28],
		b: [[30820, "Gorrock, Heart of Ore", 262, 105e9, 100, 2, 4, 0, 2, 0]] },
	{ id: 90011, n: "Vigil of Storms", k: 'n', lv: 250, e: ['dg_storm', 99, 86, ''], t: 1560, maps: ['dg_storm'], vida: [100, 165, 240], reviver: [3, 3, 1], tempo: [16, 21, 26],
		b: [[30830, "Baldric, Living Storm", 262, 100e9, 100, 4, 4, 6, 2, 0]] },
	{ id: 90012, n: "The Final Act", k: 'n', lv: 250, e: ['dg_stage', 50, 34, ''], t: 1560, maps: ['dg_stage'], vida: [105, 170, 245], reviver: [3, 3, 1], tempo: [16, 21, 26],
		b: [[30840, "Celestine, Marionette", 262, 105e9, 100, 7, 4, 6, 1, 0]] },
	{ id: 90013, n: "Edge of the Fallen Star", k: 'n', lv: 250, e: ['dg_star', 99, 72, ''], t: 1560, maps: ['dg_star'], vida: [110, 180, 260], reviver: [3, 3, 1], tempo: [16, 21, 26],
		b: [[30850, "Astraxis, Fallen Star", 262, 110e9, 100, 3, 4, 9, 2, 0]] },
	{ id: 90014, n: "The Unspent Hour", k: 'n', lv: 250, e: ['dg_sand', 150, 136, ''], t: 1680, maps: ['dg_sand'], vida: [100, 165, 240], reviver: [3, 3, 1], tempo: [18, 23, 28],
		b: [[30860, "Neferkhet, Hourkeeper", 262, 100e9, 100, 8, 4, 1, 2, 0], [30863, "Hourglass of Return", 255, 3e9, 100, 0, 1, 0, 1, 0]] },
	{ id: 90015, n: "The Ember Front", k: 'n', lv: 250, e: ['dg_ember', 104, 32, ''], t: 1800, maps: ['dg_ember'], vida: [105, 170, 245], reviver: [4, 3, 1], tempo: [20, 25, 30],
		b: [[30870, "Hadrian, Deposed King", 262, 105e9, 100, 3, 4, 7, 2, 0]] },
	{ id: 90016, n: "The Ferryman's Toll", k: 'n', lv: 250, e: ['dg_ferry', 50, 35, ''], t: 1560, maps: ['dg_ferry'], vida: [100, 165, 240], reviver: [3, 3, 1], tempo: [16, 21, 26],
		b: [[30880, "Kharon, the Ferryman", 262, 100e9, 100, 1, 4, 1, 1, 0]] },
	{ id: 90017, n: "The Fourfold Crown", k: 'n', lv: 250, e: ['dg_prism', 105, 280, ''], t: 1680, maps: ['dg_prism'], vida: [120, 190, 270], reviver: [4, 3, 1], tempo: [18, 23, 28], partes: [480, 130, 130, 130, 130],
		b: [[30894, "Quadrion, the Fourfold", 262, 57.6e9, 100, 0, 1, 6, 2, 0], [30890, "Pyrra, the Flame Coil", 258, 15.6e9, 100, 3, 3, 9, 2, 0], [30891, "Marea, the Tide Coil", 258, 15.6e9, 100, 1, 3, 9, 2, 0], [30892, "Zefira, the Gale Coil", 258, 15.6e9, 100, 4, 3, 9, 2, 0], [30893, "Terragon, Venom Coil", 258, 15.6e9, 100, 2, 3, 9, 2, 0]] },
	// Provações (#1533): solo, de uma classe. Os cinco números são os graus, de I a V.
	{ id: 91001, n: 'The Endless Hunt', k: 'n', prova: 'Windhawk', lv: 250, e: ['dg_frost', 99, 92, ''], t: 1200, maps: ['dg_frost'], vida: [0.5, 2, 8, 30, 110], reviver: [1, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20],
		b: [[30970, 'Hati, the Endless Quarry', 252, 0.5e9, 100, 1, 2, 2, 2, 0]] },
	{ id: 91002, n: 'Path of the Heavens', k: 'n', prova: 'Sky Emperor', lv: 250, e: ['dg_twins', 49, 36, ''], t: 1200, maps: ['dg_twins'], vida: [0.5, 2, 8, 30, 110], reviver: [1, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20],
		b: [[30971, 'Astraea, Keeper of the Path', 252, 0.5e9, 100, 6, 2, 8, 2, 0]] },
	{ id: 91003, n: 'Vigil of the Faithful', k: 'n', prova: 'Cardinal', lv: 250, e: ['dg_grove', 100, 90, ''], t: 1500, maps: ['dg_grove'], vida: [0.2, 0.8, 3, 9, 30], reviver: [1, 1, 1, 0, 0], tempo: [15, 15, 17, 20, 25],
		b: [[30972, 'The Hollow Bishop', 252, 0.3e9, 100, 7, 2, 6, 1, 0]] },
	{ id: 91004, n: 'Library of Elements', k: 'n', prova: 'Arch Mage', lv: 250, e: ['dg_clock', 50, 33, ''], t: 1200, maps: ['dg_clock'], vida: [0.5, 2, 8, 30, 110], reviver: [1, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20],
		b: [[30975, 'The Living Codex', 252, 0.5e9, 100, 0, 4, 0, 2, 0]] },
	// as 14 Provações de 29/12 (#1572 a #1575)
	{ id: 91005, n: "High Noon", k: 'n', prova: 'Night Watch', lv: 250, e: ['dg_ferry', 50, 36, ''], t: 1200, maps: ['dg_ferry'], vida: [0.5, 2, 8, 30, 110], reviver: [2, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20],
		b: [[30979, "Black Barrel, Gunner", 252, 0.5e9, 100, 9, 2, 1, 1, 0], [30981, "Marked Decoy", 252, 0.015e9, 100, 0, 1, 0, 0, 0]] },
	{ id: 91006, n: "Moonlit Duel", k: 'n', prova: 'Shinkiro / Shiranui', lv: 250, e: ['dg_lantern', 106, 87, ''], t: 1200, maps: ['dg_lantern'], vida: [0.5, 2, 8, 30, 110], reviver: [2, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20], duas: 1,
		b: [[30982, "Tsukikage, the Waning", 252, 0.25e9, 100, 7, 2, 7, 2, 0], [30983, "Hikage, the Rising", 252, 0.25e9, 100, 6, 2, 7, 2, 0]] },
	{ id: 91007, n: "Garden of Hunger", k: 'n', prova: 'Biolo', lv: 250, e: ['dg_grove', 100, 90, ''], t: 1200, maps: ['dg_grove'], vida: [0.5, 2, 8, 30, 110], reviver: [2, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20],
		b: [[30985, "Tanith, Hungry Garden", 252, 0.5e9, 100, 4, 2, 3, 2, 0]] },
	{ id: 91008, n: "The Silent Choir", k: 'n', prova: 'Troubadour / Trouvere', lv: 250, e: ['dg_stage', 50, 34, ''], t: 1200, maps: ['dg_stage'], vida: [0.5, 2, 8, 30, 110], reviver: [2, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20],
		b: [[30987, "Shirahime, the Silent", 252, 0.5e9, 100, 4, 2, 7, 2, 0]] },
	{ id: 91009, n: "The Watcher's Eye", k: 'n', prova: 'Shadow Cross', lv: 250, e: ['dg_clock', 50, 33, ''], t: 1200, maps: ['dg_clock'], vida: [0.5, 2, 8, 30, 110], reviver: [2, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20],
		b: [[30989, "Argus, Sleepless Eye", 252, 0.5e9, 100, 7, 2, 6, 2, 0]] },
	{ id: 91010, n: "A Thousand Fists", k: 'n', prova: 'Inquisitor', lv: 250, e: ['demonspace', 76, 53, ''], t: 1200, maps: ['demonspace'], vida: [0.3, 1.1, 4.5, 17, 65], reviver: [2, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20],
		b: [[30991, "Kragg, Iron Penitent", 252, 0.5e9, 100, 7, 2, 2, 2, 0], [30993, "Seal of Endurance", 252, 0.015e9, 100, 0, 1, 0, 0, 0]] },
	{ id: 91011, n: "The Last Charge", k: 'n', prova: 'Dragon Knight', lv: 250, e: ['dg_sand', 150, 137, ''], t: 1200, maps: ['dg_sand'], vida: [0.5, 2, 8, 30, 110], reviver: [2, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20],
		b: [[30994, "Vermithrax", 252, 0.5e9, 100, 7, 2, 9, 2, 0]] },
	{ id: 91012, n: "The Unbroken Gate", k: 'n', prova: 'Imperial Guard', lv: 250, e: ['dg_storm', 99, 92, ''], t: 1500, maps: ['dg_storm'], vida: [0.3, 1.3, 5.5, 20, 75], reviver: [2, 1, 1, 0, 0], tempo: [15, 15, 17, 20, 25],
		b: [[30996, "Hrym, Gatebreaker", 252, 0.4e9, 100, 4, 2, 0, 2, 0]] },
	{ id: 91013, n: "Scrap Colossus", k: 'n', prova: 'Meister', lv: 250, e: ['dg_vein', 124, 22, ''], t: 1200, maps: ['dg_vein'], vida: [0.5, 2, 8, 30, 110], reviver: [2, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20],
		b: [[30963, "Scrap Colossus", 252, 0.5e9, 100, 0, 2, 0, 2, 0], [30964, "Drill Arm", 252, 0.015e9, 100, 0, 1, 0, 1, 0], [30965, "Furnace Arm", 252, 0.015e9, 100, 3, 1, 0, 1, 0], [30966, "Pressure Core", 252, 0.015e9, 100, 0, 1, 0, 2, 0]] },
	{ id: 91014, n: "House of Masks", k: 'n', prova: 'Abyss Chaser', lv: 250, e: ['dg_nine', 99, 88, ''], t: 1200, maps: ['dg_nine'], vida: [0.3, 1.1, 4.5, 17, 65], reviver: [2, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20],
		b: [[30968, "The Face of No One", 252, 0.5e9, 100, 7, 2, 6, 1, 0]] },
	{ id: 91015, n: "Domain of the Four", k: 'n', prova: 'Elemental Master', lv: 250, e: ['dg_star', 99, 74, ''], t: 1200, maps: ['dg_star'], vida: [0.3, 1.1, 4.5, 17, 65], reviver: [2, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20],
		b: [[30953, "Ra-Kheper", 252, 0.5e9, 100, 2, 2, 7, 2, 0]] },
	{ id: 91016, n: "The Hundred Souls", k: 'n', prova: 'Soul Ascetic', lv: 250, e: ['dg_lantern', 106, 87, ''], t: 1200, maps: ['dg_lantern'], vida: [0.15, 0.7, 3, 14, 55], reviver: [2, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20],
		b: [[30955, "Tsukuyo, Soul Shepherd", 252, 0.5e9, 100, 3, 2, 6, 1, 0]] },
	{ id: 91017, n: "Three Old Spirits", k: 'n', prova: 'Spirit Handler', lv: 250, e: ['dg_grove', 100, 90, ''], t: 1200, maps: ['dg_grove'], vida: [0.5, 2, 8, 30, 110], reviver: [2, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20], partes: [300, 300, 400],
		b: [[30957, "Old Stripe, of the Hill", 252, 0.15e9, 100, 3, 2, 2, 2, 0], [30958, "Old Shell, of the Sea", 252, 0.15e9, 100, 1, 2, 2, 2, 0], [30959, "Old Root, of the Earth", 252, 0.2e9, 100, 0, 2, 6, 2, 0]] },
	{ id: 91018, n: "The Impossible Exam", k: 'n', prova: 'Hyper Novice', lv: 250, e: ['dg_clock', 50, 33, ''], t: 1200, maps: ['dg_clock'], vida: [0.3, 1.1, 4.5, 17, 65], reviver: [2, 1, 1, 0, 0], tempo: [12, 12, 14, 16, 20],
		b: [[30945, "The Examiner", 252, 0.5e9, 100, 7, 2, 6, 2, 0], [30947, "Locked Answer", 252, 0.015e9, 100, 0, 1, 0, 0, 0]] },
];
/**
 * O aviso de cada mecânica no painel da luta: (n, segundos, quem, nomes da dungeon) -> [tom, texto]. A chave é a do servidor ("av" em dungeon_motor.hpp).
 * `nomes`, no guia de cada dungeon, troca as palavras: ajudante(s), onda, selo, coracao, chegou, salvos, gemeas.
 */
const PECAS = ['', 'Torre: a linha e a coluna', 'Bispo: as diagonais', 'Cavalo: as casas em L', 'Dama: linha, coluna e diagonais'];
const ESCUDO = ['Water', 'Earth', 'Fire', 'Wind'], CONTRA = ['Wind', 'Fire', 'Water', 'Earth'], ASTROS = ['Sol', 'Lua', 'Estrela'];
/** Os Arcanos do Abismo (#1829, #1830), na ordem do servidor (1 a 18): [carta, nome, a regra, o que fazer, carta invertida, o que muda do VI em diante]. Quem vence fica com a carta. */
export const ARCANOS = [
	[300288, 'The Tower', 'O chão cai aos poucos e não volta.', 'Cada buraco tira lugar de desviar: vença antes que falte chão.', 300289, 'cai mais depressa'],
	[27367, 'The World', 'Outro chefe empresta um golpe a cada etapa.', 'Leia o aviso no alto: pode vir ponteiro, grade, muralha, lados, meteoro, bomba ou redemoinho.', 300168, 'o golpe troca a cada 40 s'],
	[27136, 'The Moon', 'O chefe vira cinco, e cada lua queima em volta de si.', 'Só o marcado é o verdadeiro. Golpe em área nas cópias volta para quem bateu.', 300166, 'três luas queimam de cada vez'],
	[27130, 'The Star', 'Chovem estrelas a luta inteira.', 'Não fique parado, e guarde o espaço para as outras mecânicas.', 300132, 'chove mais'],
	[27132, 'The Chariot', 'O chefe investe de parede a parede.', 'Saia da faixa no chão e vá atrás dele: o dano para enquanto ele corre.', 300134, 'faixa mais larga, e bate mais forte'],
	[27135, 'The Emperor', 'Com um guarda de pé, o chefe só sofre 30% do dano.', 'Derrube os guardas primeiro, sempre.', 300163, 'três guardas'],
	[27138, 'The Hierophant', 'Três sacerdotes curam o chefe enquanto estiverem de pé.', 'Derrube os sacerdotes assim que aparecerem.', 300284, 'quatro sacerdotes, e cura maior'],
	[27139, 'The Devil', 'O grupo bate 30% mais e recebe 50% mais dos golpes.', 'Um erro quase mata, e dois matam.', 300165, 'recebe 75% mais'],
	[27137, 'The Lovers', 'Com o chefe em campo, dois do grupo ficam ligados: longe um do outro, os dois perdem vida.', 'Fiquem perto. Sozinho, a ligação é com o círculo no chão.', 300136, 'perde mais vida'],
	[27134, 'The Hermit', 'Cada um por si: cura e buff dos outros não pegam.', 'Leve poção e faça os seus próprios buffs. Reviver ainda funciona.', 300282, 'toda cura entra 30% menor'],
	[300286, 'The High Priestess', 'O véu: por 15 s ele corta 35% do dano físico, e por 15 s 35% do mágico.', 'O aviso diz qual está cortado. Guarde o golpe forte para a hora certa.', 300287, 'corta 45%'],
	[27366, 'The Hanged Man', 'Por 5 s depois de cada golpe grande, curar machuca.', 'Cure antes do golpe ou espere passar. Não mata: para em 30% da vida.', 300285, 'dura 7 s'],
	[27365, 'Wheel Of Fortune', 'A cada 30 s o chefe troca de elemento e pega emprestado outro golpe.', 'Use o elemento contrário ao do aviso e olhe qual mecânica veio.', 300167, 'gira a cada 20 s'],
	[27140, 'The Strength', 'Da metade da vida para baixo, tudo nele vem mais rápido.', 'Guarde buffs, poções e chances de levantar para a segunda metade.', 300164, 'ainda mais rápido'],
	[27131, 'The Temperance', 'Toda cura vale metade.', 'Errar pouco vale mais que curar muito.', 300133, 'vale um terço'],
	[27129, 'The Justice', 'De tempos em tempos, quem mais bateu no chefe perde 30% da vida.', 'O aviso diz quem é, 3 s antes: cure essa pessoa.', 300131, 'perde 45%'],
	[27133, 'The Death', 'Ninguém levanta. E a foice leva quem estiver com menos de 40% da vida.', 'A foice avisa 4 s antes: encha a vida do grupo.', 300135, 'leva abaixo de 50%'],
	[27364, 'The Fool', 'A cada 45 s, os buffs do grupo caem.', 'Refaça os seus logo depois do aviso. Comida da mesa fica.', 300283, 'a cada 30 s'],
];
/** O Arcano `n` (1 a 18) no nível `ab` do Abismo: { id, n, regra, dica }. Do VI em diante é a carta invertida. */
export function arcano(n, ab) {
	const a = ARCANOS[n - 1], inv = ab >= 6;
	return a ? { id: inv ? a[4] : a[0], n: inv ? `${a[1]}, invertida` : a[1], regra: inv ? `${a[2]} Invertida: ${a[5]}.` : a[2], dica: a[3] } : null;
}
export const AVISOS = {
	laco: (n, s, q) => ['bad', n > 1 ? `${q} estão ligados: um dentro do círculo verde-claro do outro!` : 'A ligação é com o círculo verde-claro: fique dentro dele'],
	veu: n => ['warn', n === 1 ? 'O véu corta o dano físico: é a vez da magia' : 'O véu corta a magia: é a vez do dano físico'],
	juizo: (n, s, q) => ['bad', `${q} vai ser julgado: perde ${n}% da vida em ${s} s. Cure!`],
	foice: (n, s) => ['bad', `A foice vem em ${s} s: quem estiver com menos de ${n}% da vida cai`],
	varre: () => ['bad', 'Os buffs do grupo caíram: refaça os seus'],
	roda: n => ['warn', `A roda girou: escudo de ${ESCUDO[n - 1]}, use ${CONTRA[n - 1]}`],
	guardas: n => ['bad', n > 1 ? `Derrube os ${n} guardas: o chefe só sofre 30% do dano` : 'Derrube o último guarda: o chefe só sofre 30% do dano'],
	sacerdotes: n => ['bad', n > 1 ? `${n} sacerdotes curam o chefe: derrube-os` : 'O último sacerdote cura o chefe: derrube-o'],
	dupla: (_n, sec) => ['bad', `Duas mecânicas juntas! Saia das marcas: ${sec} s`],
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
	// 29/12
	lanterna: n => (n === 2 ? ['bad', 'A lanterna parou: derrube quem entrou na luz'] : n === 1 ? ['warn', 'A lanterna espera por você: volte para a luz'] : ['info', 'Ande com a lanterna. Fora da luz, o escuro fere']),
	ponto: n => (n === 2 ? ['bad', 'Ponto em disputa: derrube quem está perto dele'] : n === 1 ? ['warn', 'Corra para o círculo aceso e fique nele'] : ['info', 'Dominando: não saia do círculo']),
	minerio: (n, s, q, x) => ['warn', `${x.minerio || 'Pegue os minérios e leve à forja'}: ${n === 1 ? 'falta 1' : `faltam ${n}`}`],
	raio: (n, s, q) => ['bad', `${q} leva o raio: para dentro de um para-raios azul! ${s} s`],
	sequencia: (n, s) => ['bad', `Decore a ordem das ${n} placas e pise em cada uma na sua vez. ${s} s`],
	muralha: () => ['bad', 'Uma parede vem vindo: fique na altura do vão'],
	chao: (n, s) => ['bad', `A borda do chão vai cair: venha para o meio! ${s} s`],
	terreno: (n, s) => ['warn', `Terreno de ${ESCUDO[n - 1]}: traga o chefe para dentro e use ${CONTRA[n - 1]}`],
	ampulheta: (n, s) => ['bad', `Quebre a ampulheta em ${s} s, ou a vida dele volta`],
	voltou: () => ['bad', 'O tempo voltou, e a ferida dele também'],
	copias: () => ['warn', 'Olhe bem qual está marcado: só ele é de verdade'],
	investida: () => ['bad', 'Ele vai investir: saia da faixa!'],
	aberto: (n, s) => ['info', n ? 'Ele parou na parede: alcance-o' : `Bateu na parede! Dano em dobro por ${s} s`],
	cobrir: (n, s) => ['bad', `Fique na faixa azul e segure o golpe no lugar do portão! ${s} s`],
	perto: () => ['info', 'Só vale golpe de dentro do círculo azul, colado nele'],
	alma: () => ['warn', 'Almas no chão: passe por cima antes que voltem para ele'],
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
	// ---- 29/12: guias das dez e das 14 Provações
	90008: {
		frase: 'O escuro morde. Leve a lanterna até o fim, e lute dentro da luz dela.',
		nomes: { onda: 'Sopro frio', ajudante: 'Derrube o Chainbound antes que cure o rei', ajudantes: 'Derrube os {n} Chainbound antes que curem o rei', selo: 'Derrube as quatro sombras nos cantos' },
		mapas: [['dg_lantern', 'Jardim sem lua', 200, 48, 26, 112], ['dg_lantern', 'Praça do rei', 200, 84, 76, 44]],
		historia: [
			'O jardim tinha mil lanternas e um rei que não dormia. Uma noite ele pediu que apagassem uma, só para descansar os olhos. Depois outra.',
			'Quando restou a última, a acendedora fugiu com ela no colo. O rei ficou no escuro, e o escuro aprendeu a obedecer.',
			'Lumen voltou para acender tudo de novo. Ela sabe o caminho. Só não consegue fazê-lo sozinha.'],
		etapas: [
			{ t: 'A última lanterna', fazer: 'Leve Lumen até a praça', d: 'Lumen anda pelo jardim com um círculo de luz. Fora dele você perde vida a cada segundo. Ela para quando um inimigo entra na luz, ou quando não há ninguém perto.', dica: 'Fique na luz e derrube quem entrar: a luz só anda com o caminho limpo. O grupo no Auto Caça acompanha sozinho.', m: 0, p: [[105, 36, 'Você chega aqui', 'go', 'r'], [62, 54, 'Primeira curva', 'go', 'd'], [62, 98, 'Segunda curva', 'go', 'l'], [106, 98, 'A praça', 'boss', 'u']] },
			{ t: 'O rei apagado', fazer: 'Leve Nihil a 65%', boss: 1, d: 'Lumen dá voltas na praça, e a luz vai junto. O escuro tira 8%, 10% ou 12% da vida por segundo. Círculos explodem no chão enquanto isso.', dica: 'Ande com a luz, sem pressa. Quem bate de longe fica no meio dela; quem bate de perto espera o rei entrar.', m: 1, p: [[106, 98, 'Nihil', 'boss']] },
			{ t: 'As sombras nos cantos', fazer: 'Derrube as quatro sombras', boss: 1, d: 'O rei se protege e quatro sombras fecham os cantos da praça. A lanterna continua andando.', dica: 'Bata em cada uma quando a luz passar por ela. Qualquer ordem serve. Se o tempo acabar, tudo explode e elas voltam.', m: 1, p: [[97, 107, 'Sombra', 'mob', 'l'], [115, 107, 'Sombra', 'mob', 'r'], [97, 90, 'Sombra', 'mob', 'l'], [115, 90, 'Sombra', 'mob', 'r']] },
			{ t: 'Vozes acorrentadas', fazer: 'Leve Nihil a 30%', boss: 1, d: 'Lanças cruzam a praça, os Chainbound correm até o rei e um sopro frio atinge todos a cada 12 segundos.', dica: 'Chainbound que encosta nele cura de 1% a 2% da vida. Eles têm de atravessar a luz: espere ali.', m: 1, p: [[106, 98, 'Nihil', 'boss'], [106, 81, 'Chainbound', 'mob', 'd'], [106, 116, 'Chainbound', 'mob', 'u'], [87, 98, 'Chainbound', 'mob', 'u'], [125, 98, 'Chainbound', 'mob', 'u']] },
			{ t: 'Uma chama contra a noite', fazer: 'Derrote Nihil', boss: 1, d: 'Agora alguém recebe a marca, que explode em volta de quem a carrega. A luz é pequena, e a marca pede distância.', dica: 'Quem tem o ! fica na beira da luz, longe dos outros. São 5 segundos.', m: 1, p: [[106, 98, 'Nihil', 'boss']] }],
		chefes: new Map([
			[30800, { papel: 'Rei sem luz', fases: [65, 30], resumo: 'O maior perigo não é ele, é o escuro. Dentro da luz, a luta é justa.', golpes: [
				['Escuro', 'Fora da luz da lanterna: 8%, 10% ou 12% da vida máxima por segundo.', 'Fique dentro do círculo dourado.', 2],
				['Marca da noite', 'Em 5,5 s, tira 25% de quem carrega e 80% de quem está perto.', 'Afaste-se do grupo, sem sair da luz.', 2],
				['Lança escura', 'Um risco atravessa a praça e tira 70% da vida máxima.', 'Dê dois passos para o lado.', 2],
				['Espada do rei', 'A cada 3 s, 10%, 15% ou 20% da vida máxima de quem ele mira. De longe, metade.', 'Resistência a Undead e a chefe; de longe, a Dark.', 1],
				['Sopro frio', 'Abaixo de 65%, a cada 12 s, 11%, 15% ou 19% da vida de todos.', 'Cure o grupo. Resistência a Dark corta.', 1]] }],
			[30804, { papel: 'Sombra do rei', resumo: 'Fica no canto e não ataca.', golpes: [['Canto escuro', 'Só dá para lutar com ela em paz quando a luz passa.', 'Ataque com Holy.', 1]] }]]),
	},
	90009: {
		frase: 'Nove máscaras, nove arenas, nove jeitos de morrer. A última não tem nome.',
		nomes: { onda: 'Bocejo', ajudante: 'Derrube a aranha antes que cure Aracne', ajudantes: 'Derrube as {n} aranhas antes que curem Aracne' },
		mapas: [['dg_nine', 'As nove arenas', 200, 14, 18, 168], ['dg_nine', 'A arena sem nome', 200, 137, 134, 46]],
		historia: [
			'O escultor fez nove máscaras para nove pecados e as pendurou longe umas das outras, para que não conversassem.',
			'Não adiantou. Cada uma encontrou alguém para vestir, e a nona, que ele nunca terminou, vestiu o próprio escultor.',
			'Quem vence uma máscara é levado à próxima. Não há porta de volta entre elas.'],
		etapas: [
			{ t: 'Fúria', fazer: 'Derrote Rakshar', boss: 1, d: 'Um tigre que bate rápido. Em volta dele um círculo explode sem parar.', dica: 'De longe, é só bater. De perto, entre depois da explosão e saia antes da próxima.', m: 0, p: [[39, 44, 'Rakshar', 'boss', 'u']] },
			{ t: 'Ganância', fazer: 'Derrote Velmont', boss: 1, d: 'O vampiro risca a arena com lanças, por cima de quem ele mira.', dica: 'As lanças sempre passam por alguém. Dê dois passos para o lado e continue.', m: 0, p: [[99, 44, 'Velmont', 'boss', 'u']] },
			{ t: 'Paciência', fazer: 'Derrote Aracne', boss: 1, d: 'Aranhas pequenas correm até ela para curá-la, e círculos explodem no chão.', dica: 'As aranhas primeiro: cada uma que chega devolve de 1% a 2% da vida dela.', m: 0, p: [[160, 44, 'Aracne', 'boss', 'l']] },
			{ t: 'Fome', fazer: 'Derrote Varg', boss: 1, d: 'Ele mira em alguém e investe em linha reta até a parede. Em pé, seu golpe vale metade; batido na parede, vale o dobro.', dica: 'Saia da faixa e corra até onde ele vai bater. São 3 a 4 segundos de dano em dobro.', m: 0, p: [[160, 99, 'Varg', 'boss', 'l']] },
			{ t: 'Vaidade', fazer: 'Derrote Hera', boss: 1, d: 'A arena se divide em dourado e azul, e cada um recebe um símbolo: Sol ou Lua.', dica: 'Veja o símbolo ao lado do seu nome no painel e corra para o lado dele.', m: 0, p: [[99, 99, 'Hera', 'boss', 'u']] },
			{ t: 'Mentira', fazer: 'Derrote Jester', boss: 1, d: 'Ele vira cinco. O verdadeiro aparece marcado no chão por 2 segundos, logo depois de trocarem de lugar.', dica: 'Eles não andam: decore qual é. Bater no falso tira 8% da sua vida.', m: 0, p: [[39, 99, 'Jester', 'boss', 'r']] },
			{ t: 'Luto', fazer: 'Derrote Lilith', boss: 1, d: 'Um meteoro cai em alguém, e a dor se divide entre quem está no círculo dourado.', dica: 'Todos no círculo. Sozinho, ele tira 25% por pessoa viva do grupo.', m: 0, p: [[39, 157, 'Lilith', 'boss', 'd']] },
			{ t: 'Preguiça', fazer: 'Derrote Gloam', boss: 1, d: 'Um redemoinho puxa todos três vezes para o centro, e o centro explode. Um bocejo atinge a arena a cada 12 segundos.', dica: 'Corra para a borda já no primeiro puxão.', m: 0, p: [[99, 157, 'Gloam', 'boss', 'd']] },
			{ t: 'A nona máscara', fazer: 'Leve The Nameless a 50%', boss: 1, d: 'Cinco placas acendem numa ordem. Depois a arena explode uma vez para cada uma, e só a placa da vez é segura.', dica: 'No Normal a placa da vez acende de novo. No Difícil e no Pesadelo, é de memória.', m: 1, p: [[160, 166, 'Placa', 'go', 'u'], [151, 157, 'Placa', 'go', 'l'], [169, 157, 'Placa', 'go', 'r'], [160, 148, 'Placa', 'go', 'd'], [160, 157, 'The Nameless', 'boss', 'd']] },
			{ t: 'O rosto por baixo', fazer: 'Derrote The Nameless', boss: 1, d: 'As placas continuam, com o meteoro dividido, lanças e uma onda a cada 12 segundos.', dica: 'Entre uma ordem e outra, volte para o meio: de lá, toda placa está perto.', m: 1, p: [[160, 157, 'The Nameless', 'boss', 'd']] }],
		chefes: new Map([
			[30810, { papel: 'Primeira máscara, a Fúria', resumo: 'O mais rápido dos nove.', golpes: [['Rugido', 'Um círculo em volta dele explode sem parar: 60% da vida máxima.', 'Lute de longe, ou entre e saia.', 2]] }],
			[30811, { papel: 'Segunda máscara, a Ganância', resumo: 'Não tem muita vida.', golpes: [['Riscos de sangue', 'Lanças atravessam a arena e tiram 70%.', 'Saia para o lado.', 2]] }],
			[30812, { papel: 'Terceira máscara, a Paciência', resumo: 'Ela não tem pressa. Você tem.', golpes: [['Filhotes', 'Aranhas correm até ela e a curam de 1% a 2%.', 'Derrube antes que cheguem.', 1]] }],
			[30813, { papel: 'Quarta máscara, a Fome', resumo: 'Em pé, recebe metade do dano. Na parede, o dobro.', golpes: [['Investida', 'Atravessa a arena em linha reta e tira 70%.', 'Saia da faixa e siga até a parede.', 2]] }],
			[30814, { papel: 'Quinta máscara, a Vaidade', resumo: 'Quer que todos a olhem, cada um do seu lado.', golpes: [['Dois lados', 'Quem está no lado errado perde 80%.', 'Corra para o lado do seu símbolo.', 2]] }],
			[30815, { papel: 'Sexta máscara, a Mentira', resumo: 'Cinco iguais, um verdadeiro.', golpes: [['Espelhos', 'Troca de lugar com quatro cópias a cada 12 a 16 s. Bater numa cópia tira 8% da sua vida.', 'Decore qual foi marcado.', 1]] }],
			[30816, { papel: 'Sétima máscara, o Luto', resumo: 'O que ela sente, vocês dividem.', golpes: [['Meteoro dividido', 'A dor se reparte entre quem está no círculo dourado.', 'Todos dentro.', 2]] }],
			[30817, { papel: 'Oitava máscara, a Preguiça', resumo: 'Lenta, e quer companhia.', golpes: [['Abraço', 'Puxa três vezes e explode o centro: 80%.', 'Corra para fora sem parar.', 2]] }],
			[30818, { papel: 'Nona máscara, sem nome', fases: [50], resumo: 'Mais de um terço da vida da luta. Usa a memória contra você.', golpes: [
				['Ordem das placas', 'Fora da placa da vez, 75% da vida máxima.', 'Decore 3, 4 ou 5 lugares e ande na ordem.', 2],
				['Garras', 'A cada 3 s, 9%, 14% ou 19% da vida de quem ele mira. De longe, metade.', 'Resistência a Insect e a chefe; de longe, a Dark.', 1],
				['Bocejo', 'Abaixo de 50%, a cada 12 s, 11%, 15% ou 19% da vida de todos.', 'Cure o grupo. Resistência a Dark corta.', 1]] }]]),
	},
	90010: {
		frase: 'A casca dele é a montanha. Só o minério da própria mina a quebra.',
		nomes: { onda: 'Desmoronamento', minerio: 'Pegue os minérios e leve à forja' },
		mapas: [['dg_vein', 'Salão da veia', 200, 99, 11, 50]],
		historia: [
			'A companhia abriu a mina em busca de uma veia que batia como um coração. Acharam. Continuaram cavando.',
			'Quando o último mineiro parou de bater, a montanha começou. Hoje são eles que trabalham para ela, no escuro, sem salário e sem domingo.',
			'A forja velha ainda funciona. É a única coisa ali embaixo que nunca foi da montanha.'],
		etapas: [
			{ t: 'Turno da noite', fazer: 'Derrote as ondas', d: 'Duas ondas de 10, metade Buried Miners, metade Ore Golems, saem das galerias.', dica: 'Junte todos no meio do salão.', m: 0, p: [[124, 21, 'Você chega aqui', 'go', 'r'], [112, 50, 'Mineiros', 'mob', 'r'], [138, 49, 'Mineiros', 'mob', 'l'], [110, 21, 'Mineiros', 'mob', 'u'], [138, 21, 'Mineiros', 'mob', 'u']] },
			{ t: 'Acenda a forja', fazer: 'Entregue os minérios na forja', d: 'Minérios brilham no chão. Passe por cima para pegar um e leve até a forja, o círculo laranja. São 5, 6 ou 8. Quem carrega perde 3% da vida por segundo.', dica: 'O painel mostra quem está carregando. No grupo, cada um vai num minério diferente. Os mineiros não param de chegar.', m: 0, p: [[124, 27, 'Forja', 'loot', 'd'], [109, 50, 'Minério', 'go', 'd'], [139, 50, 'Minério', 'go', 'd'], [107, 36, 'Minério', 'go', 'r'], [141, 36, 'Minério', 'go', 'l'], [124, 53, 'Minério', 'go', 'd']] },
			{ t: 'O coração de pedra', fazer: 'Leve Gorrock a 60%', boss: 1, d: 'De tempos em tempos ele se cobre de pedra e nada o fere. Surgem minérios: leve 2 à forja (3 no Pesadelo) para quebrar a casca.', dica: 'Quando a casca subir, largue o chefe e corra para o minério mais perto. Ele continua batendo em você.', m: 0, p: [[124, 36, 'Gorrock', 'boss', 'r'], [124, 27, 'Forja', 'loot', 'd']] },
			{ t: 'Mais fundo', fazer: 'Entregue os minérios na forja', boss: 1, d: 'Ele para, protegido, e a mina inteira vem buscar o minério de volta. Agora são 6, 8 ou 10.', dica: 'Alguém segura os golens, os outros carregam.', m: 0, p: [[124, 27, 'Forja', 'loot', 'd'], [109, 19, 'Minério', 'go', 'u'], [139, 20, 'Minério', 'go', 'u'], [109, 50, 'Minério', 'go', 'd'], [139, 50, 'Minério', 'go', 'd']] },
			{ t: 'A mina se fecha', fazer: 'Derrote Gorrock', boss: 1, d: 'A casca volta com mais frequência, riscos cruzam o salão e um desmoronamento atinge todos a cada 12 segundos.', dica: 'Cure-se antes de carregar: o minério pesa, e a onda não espera.', m: 0, p: [[124, 36, 'Gorrock', 'boss', 'r'], [124, 27, 'Forja', 'loot', 'd']] }],
		chefes: new Map([[30820, { papel: 'A montanha que bate', fases: [60], resumo: 'Com a casca, ele não sente nada. A luta é decidida por quem corre até o minério.', golpes: [
			['Casca de pedra', 'Fica imune até a forja receber 2 ou 3 minérios.', 'Pegue, corra, entregue.', 2],
			['Peso do minério', 'Quem carrega perde 3% da vida máxima por segundo.', 'Vá direto, com a vida cheia.', 1],
			['Pedra que cai', 'Um círculo enche, explode e tira 80%.', 'Saia antes de encher.', 2],
			['Risco de fenda', 'No fim, atravessa o salão e tira 70%.', 'Dê dois passos para o lado.', 2],
			['Punho', 'A cada 3 s, 11%, 16% ou 21% da vida de quem ele mira. De longe, metade.', 'Resistência a Formless e a chefe; de longe, a Earth.', 1],
			['Desmoronamento', 'Na última parte, a cada 12 s, 11%, 15% ou 19% de todos.', 'Cure o grupo. Resistência a Earth corta.', 1]] }]]),
	},
	90011: {
		frase: 'O raio vai cair em alguém. Que caia no lugar certo.',
		nomes: { onda: 'Trovão', ajudante: 'Derrube o Static Bat antes que cure Baldric', ajudantes: 'Derrube os {n} Static Bats antes que curem Baldric' },
		mapas: [['dg_storm', 'Ilha dos para-raios', 200, 68, 73, 62]],
		historia: [
			'Baldric era o vigia da ilha. Seu trabalho era ficar de pé na tempestade e contar os segundos entre a luz e o trovão.',
			'Um dia não houve segundo nenhum. O raio entrou nele e gostou.',
			'As quatro hastes são da época em que ele ainda tinha medo.'],
		etapas: [
			{ t: 'Antes do trovão', fazer: 'Derrote as ondas', d: 'Duas ondas de 10 Thunder Sentries e Static Bats.', dica: 'São todos de Wind: Earth fere mais.', m: 0, p: [[99, 86, 'Você chega aqui', 'go', 'd'], [84, 116, 'Sentries', 'mob', 'l'], [114, 116, 'Sentries', 'mob', 'r'], [84, 92, 'Sentries', 'mob', 'l'], [114, 92, 'Sentries', 'mob', 'r']] },
			{ t: 'O escolhido do céu', fazer: 'Leve Baldric a 70%', boss: 1, d: 'Um raio marca alguém e cai em 4 a 5 segundos. Dentro de um para-raios azul, ele volta para o chefe e tira 1,5% da vida dele. Fora, tira 55% da sua.', dica: 'Quem está marcado corre para o círculo azul mais perto. Os outros saem de perto dele: ao lado, dói 80%.', m: 0, p: [[99, 104, 'Baldric', 'boss'], [85, 116, 'Para-raios', 'go', 'l'], [113, 116, 'Para-raios', 'go', 'r'], [85, 92, 'Para-raios', 'go', 'l'], [113, 92, 'Para-raios', 'go', 'r']] },
			{ t: 'As quatro hastes', fazer: 'Carregue os quatro para-raios', boss: 1, d: 'Baldric fica imune e os raios caem um atrás do outro. Cada para-raios que recebe um fica dourado. Com os quatro, a tempestade cede.', dica: 'Haste dourada não aceita outro raio: vá para uma azul.', m: 0, p: [[85, 116, 'Para-raios', 'go', 'l'], [113, 116, 'Para-raios', 'go', 'r'], [85, 92, 'Para-raios', 'go', 'l'], [113, 92, 'Para-raios', 'go', 'r']] },
			{ t: 'Olho da tempestade', fazer: 'Leve Baldric a 35%', boss: 1, d: 'Lanças de vento, morcegos que o curam e um trovão a cada 12 segundos, junto dos raios.', dica: 'Static Bat que encosta nele cura de 1% a 2%.', m: 0, p: [[99, 104, 'Baldric', 'boss'], [80, 104, 'Bats', 'mob', 'u'], [118, 104, 'Bats', 'mob', 'u'], [99, 123, 'Bats', 'mob', 'u']] },
			{ t: 'O último trovão', fazer: 'Derrote Baldric', boss: 1, d: 'As lanças viram grade: listras explodem, e logo depois os vãos.', dica: 'Grade: vá para o vão, espere a explosão e volte. O raio nunca cai junto com ela.', m: 0, p: [[99, 104, 'Baldric', 'boss']] }],
		chefes: new Map([[30830, { papel: 'O vigia que virou raio', fases: [70, 35], resumo: 'Cada raio bem levado é dano nele. O grupo que corre certo termina antes.', golpes: [
			['Raio marcado', 'Cai em quem ele escolhe: 55% da vida, e 80% em quem está ao lado.', 'Leve até um para-raios azul.', 2],
			['Lança de vento', 'Riscos atravessam a ilha e tiram 70%.', 'Dê dois passos para o lado.', 2],
			['Grade', 'Listras explodem e, em seguida, os vãos. 70% cada.', 'Vá para o vão e depois volte.', 2],
			['Lâmina', 'A cada 3 s, 10%, 15% ou 20% da vida de quem ele mira. De longe, metade.', 'Resistência a Demon e a chefe; de longe, a Wind.', 1],
			['Trovão', 'Abaixo de 70%, a cada 12 s, 12%, 16% ou 20% de todos.', 'Cure o grupo. Resistência a Wind corta.', 1]] }]]),
	},
	90012: {
		frase: 'Pise onde a luz pisou, na mesma ordem. O público odeia improviso.',
		nomes: { onda: 'Aplauso', salvos: 'Corra para um holofote' },
		mapas: [['dg_stage', 'O palco', 100, 24, 24, 52]],
		historia: [
			'O teatro fechou no meio de uma peça. O elenco nunca soube, e continuou repetindo o último ato.',
			'Celestine foi a estrela. A mão que segura os fios dela não tem dono há muito tempo, e mesmo assim não solta.',
			'Ela não quer matar ninguém. Quer que alguém acerte a marcação, para a cortina poder cair.'],
		etapas: [
			{ t: 'O elenco', fazer: 'Derrote as ondas', d: 'Três ondas de 8 Living Cards e Stagehands entram pelos cantos do palco.', dica: 'Fique no centro: o palco é pequeno, e tudo cabe numa habilidade de área.', m: 0, p: [[50, 34, 'Você chega aqui', 'go', 'd'], [34, 66, 'Elenco', 'mob', 'r'], [66, 66, 'Elenco', 'mob', 'l'], [34, 34, 'Elenco', 'mob', 'r'], [66, 34, 'Elenco', 'mob', 'l']] },
			{ t: 'Primeiro ato: a marcação', fazer: 'Leve Celestine a 70%', boss: 1, d: 'Seis placas no palco. Algumas acendem, uma por vez: 3 no Normal, 4 no Difícil, 5 no Pesadelo. Depois o palco explode uma vez para cada uma, e só a placa da vez é segura.', dica: 'Olhe a ordem inteira antes de andar. No Normal a placa da vez acende de novo; nas outras, é de memória.', m: 0, p: [[42, 58, 'Placa', 'go', 'l'], [58, 58, 'Placa', 'go', 'r'], [42, 42, 'Placa', 'go', 'l'], [58, 42, 'Placa', 'go', 'r'], [50, 60, 'Placa', 'go', 'u'], [50, 40, 'Placa', 'go', 'd'], [50, 50, 'Celestine', 'boss']] },
			{ t: 'Segundo ato: os holofotes', fazer: 'Esteja num holofote na hora', boss: 1, d: 'O palco escurece e só alguns círculos claros salvam: 2 no Normal e no Difícil, 1 no Pesadelo. São 3, 4 ou 5 vezes.', dica: 'No Difícil e no Pesadelo a luz some antes da explosão. Decore o lugar e corra.', m: 0, p: [[42, 58, 'Holofote', 'go', 'l'], [58, 58, 'Holofote', 'go', 'r'], [42, 42, 'Holofote', 'go', 'l'], [58, 42, 'Holofote', 'go', 'r']] },
			{ t: 'Terceiro ato: a tragédia', fazer: 'Leve Celestine a 35%', boss: 1, d: 'A marcação volta, e um meteoro cai em alguém: o dano se divide entre quem está no círculo dourado. A cada 12 segundos, o aplauso atinge todos.', dica: 'Meteoro: todos dentro. A marcação e o meteoro nunca vêm juntos.', m: 0, p: [[50, 50, 'Celestine', 'boss']] },
			{ t: 'Último ato', fazer: 'Derrote Celestine', boss: 1, d: 'Tudo de uma vez só: marcação, listras no palco e a marca, que explode em volta de quem a carrega.', dica: 'Com a marca (!), vá para o canto. Nas listras, vá para o vão e volte.', m: 0, p: [[50, 50, 'Celestine', 'boss']] }],
		chefes: new Map([[30840, { papel: 'A estrela sem mãos próprias', fases: [70, 35], resumo: 'Quase tudo o que ela faz é ensaiado. Quem decora a peça não leva golpe.', golpes: [
			['Marcação', 'Fora da placa da vez, 75% da vida máxima.', 'Ande na ordem em que acenderam.', 2],
			['Holofotes', 'Quem está no escuro perde 85%.', 'Corra para um círculo claro.', 2],
			['Meteoro de cena', 'O dano se divide entre quem está no círculo dourado.', 'Todos dentro.', 2],
			['Marca do contrarregra', 'Em 5,5 s, 25% em quem carrega e 80% em quem está perto.', 'Afaste-se do grupo.', 2],
			['Puxão dos fios', 'A cada 3 s, 10%, 15% ou 20% da vida de quem ela mira. De longe, metade.', 'Resistência a Demon e a chefe; de longe, a Dark.', 1],
			['Aplauso', 'Abaixo de 70%, a cada 12 s, 12%, 16% ou 20% de todos.', 'Cure o grupo. Resistência a Dark corta.', 1]] }]]),
	},
	90013: {
		frase: 'O chão cai em pedaços, sempre para dentro. No fim, sobra você e ele.',
		nomes: { onda: 'Clarão' },
		mapas: [['dg_star', 'A cratera', 200, 48, 42, 102, 10]],
		historia: [
			'A estrela caiu sem fazer barulho. Quem morava embaixo achou que tinha amanhecido.',
			'Astraxis saiu de dentro dela com fome de chão firme. Onde ele nasceu não há nada para pisar.',
			'Ele não ataca o mundo. Só o desmancha, da beira para o meio, até caber no que conhece.'],
		etapas: [
			{ t: 'O que veio junto', fazer: 'Derrote as ondas', d: 'Duas ondas de 12 Void Orbs e Umbral Shades cercam a cratera.', dica: 'Aqui o chão ainda está inteiro. Fique no centro.', m: 0, p: [[99, 72, 'Você chega aqui', 'go', 'd'], [70, 115, 'Sombras', 'mob', 'r'], [128, 115, 'Sombras', 'mob', 'l'], [78, 68, 'Sombras', 'mob', 'l'], [125, 66, 'Sombras', 'mob', 'r']] },
			{ t: 'A primeira beira', fazer: 'Leve Astraxis a 70%', boss: 1, d: 'Em 5 segundos, tudo o que está longe do centro cai. O vazio roxo tira 25% da vida por segundo. Dentro, chovem círculos.', dica: 'Quando o painel avisar, venha para o meio. O chão que caiu não volta mais.', m: 0, p: [[99, 92, 'Astraxis', 'boss']] },
			{ t: 'Sombras apertadas', fazer: 'Derrote as ondas', boss: 1, d: 'Astraxis se protege e mais duas ondas de 12 vêm, já dentro do que sobrou.', dica: 'Descanse a mana e cure o grupo antes da última onda: o próximo pedaço cai em seguida.', m: 0, p: [[80, 98, 'Sombras', 'mob', 'u'], [118, 88, 'Sombras', 'mob', 'u'], [99, 110, 'Sombras', 'mob', 'u'], [99, 74, 'Sombras', 'mob', 'd']] },
			{ t: 'A segunda beira', fazer: 'Leve Astraxis a 35%', boss: 1, d: 'O chão encolhe de novo, e agora um redemoinho puxa todos para o centro, que explode. Um clarão atinge a cratera a cada 12 segundos.', dica: 'Corra do redemoinho, mas não até a beira: o vazio dói mais.', m: 0, p: [[99, 92, 'Astraxis', 'boss']] },
			{ t: 'O último pedaço', fazer: 'Derrote Astraxis', boss: 1, d: 'Sobram 17 células em volta do centro, e a beira continua avançando sozinha, uma célula a cada 13 a 20 segundos, até parar em 11.', dica: 'Guarde as habilidades fortes para cá: quanto mais a luta demora, menos lugar há.', m: 0, p: [[99, 92, 'Astraxis', 'boss']] }],
		chefes: new Map([[30850, { papel: 'O que caiu do céu', fases: [70, 35], resumo: 'Tempo é espaço: cada minuto a mais é chão a menos.', golpes: [
			['O vazio', 'Fora do chão que sobrou, 25% da vida máxima por segundo.', 'Fique para dentro da linha roxa.', 2],
			['Chuva de brasas', 'Três ou mais círculos de uma vez. 80% da vida máxima cada um.', 'Saia antes de encher.', 2],
			['Redemoinho', 'Puxa três vezes e explode o centro: 80%.', 'Corra para fora, parando antes da beira.', 2],
			['Lança de fogo', 'No fim, riscos atravessam a cratera e tiram 70%.', 'Dê dois passos para o lado.', 2],
			['Garra', 'A cada 3 s, 11%, 16% ou 21% da vida de quem ele mira. De longe, metade.', 'Resistência a Dragon e a chefe; de longe, a Fire.', 1],
			['Clarão', 'Abaixo de 70%, a cada 12 s, 12%, 16% ou 20% de todos.', 'Cure o grupo. Resistência a Fire corta.', 1]] }]]),
	},
	90014: {
		frase: 'Ele guarda as horas que os outros perderam. E gasta uma sempre que sangra.',
		nomes: { onda: 'Hora seca', salvos: 'A areia vai subir! Corra para um lugar claro' },
		mapas: [['dg_sand', 'Coliseu de areia', 300, 118, 119, 64]],
		historia: [
			'O rei Neferkhet pediu aos deuses mais uma hora de vida. Eles deram. Ele não teve coragem de usá-la.',
			'Guardou aquela, e depois as horas dos servos, dos inimigos, da cidade. A areia do coliseu é o que sobrou delas.',
			'Toda vez que alguém o fere, ele gasta uma para que não tenha acontecido.'],
		etapas: [
			{ t: 'Guardas do poente', fazer: 'Derrote as ondas', d: 'Duas ondas de 10 Sand Serpents e Dune Wardens saem da areia.', dica: 'Fique no centro da arena.', m: 0, p: [[150, 136, 'Você chega aqui', 'go', 'd'], [136, 164, 'Guardas', 'mob', 'l'], [164, 164, 'Guardas', 'mob', 'r'], [136, 138, 'Guardas', 'mob', 'l'], [164, 138, 'Guardas', 'mob', 'r']] },
			{ t: 'A ampulheta', fazer: 'Leve Neferkhet a 70%', boss: 1, d: 'Uma ampulheta aparece na borda, com 14, 12 ou 10 segundos. Se ela não quebrar a tempo, a vida dele volta ao que era quando ela surgiu.', dica: 'Largue o chefe na hora e quebre a ampulheta. O grupo no Auto Caça vai sozinho.', m: 0, p: [[150, 151, 'Neferkhet', 'boss'], [136, 151, 'Ampulheta', 'loot', 'l'], [164, 151, 'Ampulheta', 'loot', 'r'], [150, 165, 'Ampulheta', 'loot', 'u'], [150, 137, 'Ampulheta', 'loot', 'd']] },
			{ t: 'A areia sobe', fazer: 'Esteja num lugar claro na hora', boss: 1, d: 'O coliseu afunda, menos em alguns círculos claros: 3 no Normal, 2 nas outras. São 3, 4 ou 5 vezes.', dica: 'Os lugares mudam a cada vez. Do centro, todos estão à mesma distância.', m: 0, p: [[138, 160, 'Firme', 'go', 'l'], [162, 160, 'Firme', 'go', 'r'], [138, 142, 'Firme', 'go', 'l'], [162, 142, 'Firme', 'go', 'r'], [150, 151, 'Firme', 'go', 'u']] },
			{ t: 'Horas roubadas', fazer: 'Leve Neferkhet a 35%', boss: 1, d: 'A ampulheta continua voltando, com riscos na areia e uma hora seca que atinge todos a cada 12 segundos.', dica: 'Se a ampulheta surgir longe de você, use as habilidades de movimento para chegar.', m: 0, p: [[150, 151, 'Neferkhet', 'boss']] },
			{ t: 'O último grão', fazer: 'Derrote Neferkhet', boss: 1, d: 'Agora dois ponteiros (três no Pesadelo) giram pela arena inteira, em fatias que explodem em sequência.', dica: 'Ande logo atrás de um ponteiro. A ampulheta pode surgir no meio do giro: espere a fatia dela passar.', m: 0, p: [[150, 151, 'Neferkhet', 'boss']] }],
		chefes: new Map([
			[30860, { papel: 'O guardador de horas', fases: [70, 35], resumo: 'O dano que você faz só conta de verdade quando a ampulheta quebra.', golpes: [
				['Ampulheta', 'Se não quebrar a tempo, a vida dele volta.', 'Troque de alvo na hora.', 2],
				['Areia funda', 'Fora dos círculos claros, 90% da vida máxima.', 'Corra para um deles.', 2],
				['Ponteiros', 'Fatias da arena explodem em sequência. 55% cada.', 'Ande atrás do ponteiro, perto do centro.', 2],
				['Risco na areia', 'Atravessa a arena e tira 70%.', 'Dê dois passos para o lado.', 2],
				['Cetro', 'A cada 3 s, 10%, 15% ou 20% da vida de quem ele mira. De longe, metade.', 'Resistência a Undead e a chefe; de longe, a Ghost.', 1],
				['Hora seca', 'Abaixo de 70%, a cada 12 s, 12%, 16% ou 20% de todos.', 'Cure o grupo. Resistência a Ghost corta.', 1]] }],
			[30863, { papel: 'Uma hora guardada', resumo: 'Não ataca nem anda. Tem perto de 1% da vida do chefe.', golpes: [['Voltar', 'No fim do prazo, desfaz a ferida do chefe.', 'Tudo nela, de uma vez.', 2]] }]]),
	},
	90015: {
		frase: 'Uma guerra por três círculos no chão. Quem segura o ponto, segura o rei.',
		nomes: { onda: 'Bafo da forja', ajudante: 'Derrube o Banneret antes que cure o rei', ajudantes: 'Derrube os {n} Bannerets antes que curem o rei' },
		mapas: [['dg_ember', 'A frente inteira', 160, 24, 24, 112], ['dg_ember', 'Praça central', 160, 54, 54, 54]],
		historia: [
			'Hadrian perdeu a coroa numa votação e a capital num incêndio. Dizem que as duas coisas aconteceram na mesma noite.',
			'O que sobrou do exército dele se entrincheirou no vulcão. Eles não esperam vencer. Esperam que alguém venha.',
			'Os estandartes ainda têm o brasão antigo. Cada um que cai faz o rei envelhecer dez anos.'],
		etapas: [
			{ t: 'Três estandartes', fazer: 'Domine os três pontos, um de cada vez', d: 'Um círculo acende. Fique dentro dele sem inimigos por perto, e ele enche: 12, 14 ou 17 segundos. Oathbound Knights e Crimson Bannerets vêm tomar de volta.', dica: 'Primeiro limpe, depois fique parado. Se todos saírem, o que já encheu começa a cair.', m: 0, p: [[104, 32, 'Você chega aqui', 'go', 'l'], [98, 42, '1º ponto', 'loot', 'l'], [80, 81, '2º ponto', 'loot', 'r'], [63, 118, '3º ponto', 'loot', 'l']] },
			{ t: 'O rei deposto', fazer: 'Leve Hadrian a 60%', boss: 1, d: 'Ele espera na praça central. Círculos explodem no chão, e Bannerets correm das duas entradas para curá-lo.', dica: 'Banneret que encosta nele cura de 1% a 2% da vida.', m: 1, p: [[80, 81, 'Hadrian', 'boss'], [80, 103, 'Bannerets', 'mob', 'd'], [80, 59, 'Bannerets', 'mob', 'u']] },
			{ t: 'Retomem a praça', fazer: 'Domine os dois pontos da praça', boss: 1, d: 'Hadrian se protege no meio, e a praça tem dois pontos: um ao sul, um ao norte. As ondas vêm maiores e mais rápido.', dica: 'Os inimigos chegam do lado oposto ao do ponto. Espere por eles dentro do círculo.', m: 1, p: [[80, 72, '1º ponto', 'loot', 'r'], [80, 90, '2º ponto', 'loot', 'r'], [80, 81, 'Hadrian', 'boss', 'l']] },
			{ t: 'De pé', fazer: 'Derrote Hadrian', boss: 1, d: 'Um meteoro que se divide, lanças de fogo, os últimos Bannerets e o bafo da forja a cada 12 segundos.', dica: 'Meteoro: todos no círculo dourado. A praça é estreita, então as lanças pedem passos curtos.', m: 1, p: [[80, 81, 'Hadrian', 'boss']] }],
		chefes: new Map([[30870, { papel: 'O rei sem reino', fases: [60], resumo: 'Luta melhor acompanhado. Sem os Bannerets, é só um homem cansado com uma espada boa.', golpes: [
			['Meteoro dividido', 'O dano se reparte entre quem está no círculo dourado.', 'Todos dentro.', 2],
			['Lança de fogo', 'Riscos atravessam a praça e tiram 70%.', 'Dê dois passos para o lado.', 2],
			['Brasa', 'Um círculo enche, explode e tira 80%.', 'Saia antes de encher.', 2],
			['Bannerets', 'Correm até ele e o curam de 1% a 2%.', 'Derrube nas entradas da praça.', 1],
			['Espada do rei', 'A cada 3 s, 11%, 16% ou 21% da vida de quem ele mira. De longe, metade.', 'Resistência a DemiHuman e a chefe; de longe, a Fire.', 1],
			['Bafo da forja', 'Na última parte, a cada 12 s, 11%, 15% ou 19% de todos.', 'Cure o grupo. Resistência a Fire corta.', 1]] }]]),
	},
	90016: {
		frase: 'Ondas do tamanho do barco, e cada uma tem um vão só.',
		nomes: { onda: 'Névoa do rio', salvos: 'O barco vai virar! Corra para um lugar claro' },
		mapas: [['dg_ferry', 'O convés', 100, 29, 29, 42]],
		historia: [
			'Kharon cobra uma moeda por alma e nunca errou uma conta. Até a noite em que o rio subiu e ninguém tinha troco.',
			'Ele afundou com o barco, os passageiros e a dívida. Voltou pelo mesmo rio, agora cobrando dos vivos.',
			'O convés range como se alguém andasse embaixo. É porque andam.'],
		etapas: [
			{ t: 'Todos a bordo', fazer: 'Derrote as ondas', d: 'Três ondas de 8 Deck Revenants e Unpaid Souls sobem pelos quatro cantos.', dica: 'O convés é pequeno: eles chegam rápido.', m: 0, p: [[50, 35, 'Você chega aqui', 'go', 'd'], [36, 63, 'Almas', 'mob', 'r'], [63, 63, 'Almas', 'mob', 'l'], [36, 36, 'Almas', 'mob', 'r'], [63, 36, 'Almas', 'mob', 'l']] },
			{ t: 'A parede de água', fazer: 'Leve Kharon a 70%', boss: 1, d: 'Uma parede atravessa o barco de ponta a ponta, em faixas que explodem uma depois da outra. Só há um vão nela, e ele não muda de lugar.', dica: 'Ache a falha nas primeiras faixas e vá para a mesma altura. Depois é só ficar parado: a parede passa por você.', m: 0, p: [[50, 45, 'Kharon', 'boss', 'd']] },
			{ t: 'O barco aderna', fazer: 'Esteja num lugar claro na hora', boss: 1, d: 'A água cobre o convés, menos em alguns círculos claros: 3 no Normal, 2 nas outras. São 3, 4 ou 5 vezes.', dica: 'Há uma grade fechada bem no meio do convés: desvie dela na corrida.', m: 0, p: [[37, 37, 'Firme', 'go', 'r'], [62, 37, 'Firme', 'go', 'l'], [37, 62, 'Firme', 'go', 'r'], [62, 62, 'Firme', 'go', 'l'], [50, 61, 'Firme', 'go', 'u']] },
			{ t: 'Uma moeda por alma', fazer: 'Leve Kharon a 35%', boss: 1, d: 'As paredes continuam, e agora alguém recebe a marca, que explode em volta de quem a carrega. A névoa do rio atinge todos a cada 12 segundos.', dica: 'A marca vem entre uma parede e outra: afaste-se, e já volte a procurar o vão.', m: 0, p: [[50, 45, 'Kharon', 'boss', 'd']] },
			{ t: 'A outra margem', fazer: 'Derrote Kharon', boss: 1, d: 'Paredes, um redemoinho que puxa para o centro e jatos que cruzam o convés.', dica: 'Depois do redemoinho você está na borda. É um bom lugar para ver de onde vem a próxima parede.', m: 0, p: [[50, 45, 'Kharon', 'boss', 'd']] }],
		chefes: new Map([[30880, { papel: 'O barqueiro', fases: [70, 35], resumo: 'Quase tudo se resolve antes: olhar de onde a parede vem vale mais do que correr.', golpes: [
			['Parede de água', 'Faixas explodem de um lado ao outro do barco. 75% da vida máxima.', 'Fique na altura do vão.', 2],
			['Barco virando', 'Fora dos círculos claros, 90%.', 'Corra para um deles.', 2],
			['Marca da dívida', 'Em 5,5 s, 25% em quem carrega e 80% em quem está perto.', 'Afaste-se do grupo.', 2],
			['Redemoinho', 'Puxa três vezes e explode o centro: 80%.', 'Corra para fora sem parar.', 2],
			['Remo', 'A cada 3 s, 10%, 15% ou 20% da vida de quem ele mira. De longe, metade.', 'Resistência a Undead e a chefe; de longe, a Water.', 1],
			['Névoa do rio', 'Abaixo de 70%, a cada 12 s, 12%, 16% ou 20% de todos.', 'Cure o grupo. Resistência a Water corta.', 1]] }]]),
	},
	90017: {
		frase: 'Quatro serpentes, quatro joias, e uma cabeça que quer usar todas.',
		nomes: { onda: 'Eco da coroa' },
		mapas: [['dg_prism', 'A ilha das quatro alas', 400, 28, 28, 344], ['dg_prism', 'A praça da coroa', 400, 170, 175, 58]],
		historia: [
			'A coroa foi feita para quatro reis reinarem juntos. Durou uma semana.',
			'Cada um fugiu com a sua joia para uma ponta da ilha, e as joias, sozinhas, viraram o que tinham de pior.',
			'Quadrion ficou com o aro vazio. Desde então espera que alguém junte as quatro e venha entregá-las.'],
		etapas: [
			{ t: 'A joia que queima', fazer: 'Derrote Pyrra', boss: 1, d: 'Ala do fogo. Vários círculos caem de uma vez, por cima de todos.', dica: 'Ataque com Water. Não fique dois segundos no mesmo lugar.', m: 0, p: [[105, 293, 'Pyrra, Fire', 'boss', 'r']] },
			{ t: 'A joia que afoga', fazer: 'Derrote Marea', boss: 1, d: 'Ala da água. Um redemoinho puxa três vezes, e o centro explode.', dica: 'Ataque com Wind. Corra para fora já no primeiro puxão.', m: 0, p: [[257, 265, 'Marea, Water', 'boss', 'd']] },
			{ t: 'A joia que corta', fazer: 'Derrote Zefira', boss: 1, d: 'Ala do vento. Lanças riscam a ala inteira.', dica: 'Ataque com Earth. Dois passos para o lado resolvem.', m: 0, p: [[286, 113, 'Zefira, Wind', 'boss', 'l']] },
			{ t: 'A joia que apodrece', fazer: 'Derrote Terragon', boss: 1, d: 'Ala da terra. Alguém recebe a marca, que explode em volta de quem a carrega, e círculos caem no chão.', dica: 'Ataque com Fire. Com a marca (!), longe do grupo.', m: 0, p: [[106, 109, 'Terragon, Earth', 'boss', 'r']] },
			{ t: 'A coroa inteira', fazer: 'Leve Quadrion a 50%', boss: 1, d: 'Um terreno de Water, Earth, Fire ou Wind acende na praça. Dentro dele, Quadrion recebe o dano inteiro e tem aquele elemento. Fora, só um quinto.', dica: 'Fique no centro do terreno: ele vem até você. Use o elemento que o painel diz.', m: 1, p: [[199, 203, 'Quadrion', 'boss', 'd'], [188, 203, 'Terreno', 'go', 'l'], [210, 203, 'Terreno', 'go', 'r'], [199, 211, 'Terreno', 'go', 'u'], [199, 196, 'Terreno', 'go', 'd']] },
			{ t: 'Quatro cabeças', fazer: 'Derrote Quadrion', boss: 1, d: 'O terreno continua mudando, com o meteoro dividido, lanças e o eco da coroa a cada 12 segundos.', dica: 'O terreno muda a cada 12 a 16 segundos. Leve o chefe com calma, sem correr na frente dele.', m: 1, p: [[199, 203, 'Quadrion', 'boss', 'd']] }],
		chefes: new Map([
			[30894, { papel: 'A coroa que anda', fases: [50], resumo: 'Quase metade da vida da luta. O lugar dele importa mais do que o seu.', golpes: [
				['Terreno', 'Fora do terreno aceso, seu golpe vale um quinto.', 'Traga-o para dentro.', 1],
				['Meteoro dividido', 'O dano se reparte entre quem está no círculo dourado.', 'Todos dentro.', 2],
				['Lança', 'Riscos atravessam a praça e tiram 70%.', 'Dê dois passos para o lado.', 2],
				['Quatro garras', 'A cada 3 s, 10%, 15% ou 20% da vida de quem ele mira. De longe, metade.', 'Resistência a Demon e a chefe; de longe, a Holy.', 1],
				['Eco da coroa', 'Abaixo de 50%, a cada 12 s, 12%, 16% ou 20% de todos.', 'Cure o grupo. Resistência a Holy corta.', 1]] }],
			[30890, { papel: 'Serpente do fogo', resumo: 'Ala noroeste.', golpes: [['Chuva de brasas', 'Três ou mais círculos de uma vez. 80% cada.', 'Saia antes de encher. Ataque com Water.', 2]] }],
			[30891, { papel: 'Serpente da água', resumo: 'Ala nordeste.', golpes: [['Redemoinho', 'Puxa três vezes e explode o centro: 80%.', 'Corra para fora. Ataque com Wind.', 2]] }],
			[30892, { papel: 'Serpente do vento', resumo: 'Ala sudeste.', golpes: [['Riscos', 'Lanças atravessam a ala: 70%.', 'Saia para o lado. Ataque com Earth.', 2]] }],
			[30893, { papel: 'Serpente da terra', resumo: 'Ala sudoeste.', golpes: [['Marca podre', 'Em 5,5 s, 25% em quem carrega e 80% em quem está perto.', 'Longe do grupo. Ataque com Fire.', 2]] }]]),
	},
	91005: {
		frase: 'Meio-dia no convés. Dois atiradores, e só um chapéu volta para casa.',
		nomes: { onda: 'Salva de canhão', salvos: 'Meio-dia! Esconda-se num círculo claro', selo: 'Derrube os três alvos' },
		mapas: [['dg_ferry', 'O convés', 100, 29, 29, 42]],
		historia: ['Black Barrel nunca perdeu um duelo porque nunca aceitou um justo. Aqui, ele jurou, vai ser só ele, você e o relógio.',
			'Só um Night Watch entra: quem não sabe esperar o tiro certo gasta a munição antes da hora.'],
		etapas: [
			{ t: 'A tripulação', fazer: 'Derrote as ondas', d: 'Duas levas de marinheiros salgados sobem pelos cantos.', dica: 'Grenade e Gatling resolvem todos juntos.', m: 0, p: [[50, 36, 'Você chega aqui', 'go', 'd'], [37, 62, 'Marujos', 'mob', 'r'], [62, 62, 'Marujos', 'mob', 'l'], [37, 36, 'Marujos', 'mob', 'r'], [62, 36, 'Marujos', 'mob', 'l']] },
			{ t: 'Dez passos', fazer: 'Leve o chefe a 60%', boss: 1, d: 'Ele mira em linha: um risco no chão mostra o tiro antes de ele sair.', dica: 'Saia da faixa e atire de volta. De longe, o golpe comum dele vale metade.', m: 0, p: [[50, 45, 'Black Barrel', 'boss', 'd']] },
			{ t: 'Doze badaladas', fazer: 'Esteja num círculo claro na hora', boss: 1, d: 'O convés inteiro é varrido, menos os círculos claros. São de 3 a 5 vezes.', dica: 'Os lugares mudam a cada badalada. Corra primeiro, atire depois.', m: 0, p: [[36, 36, 'Abrigo', 'go', 'r'], [63, 36, 'Abrigo', 'go', 'l'], [36, 63, 'Abrigo', 'go', 'r'], [63, 63, 'Abrigo', 'go', 'l'], [50, 62, 'Abrigo', 'go', 'u']] },
			{ t: 'Cartas na mesa', fazer: 'Derrube os três alvos', boss: 1, d: 'Três alvos surgem, e ele se protege enquanto continua atirando. Pode ser em qualquer ordem, dentro do prazo.', dica: 'Comece pelo do meio: de lá os outros dois estão ao alcance.', m: 0, p: [[38, 40, 'Alvo', 'mob', 'r'], [62, 40, 'Alvo', 'mob', 'l'], [50, 63, 'Alvo', 'mob', 'd']] },
			{ t: 'A última bala', fazer: 'Derrote Black Barrel', boss: 1, d: 'Tiros em linha, badaladas e uma salva de canhão a cada 12 segundos.', dica: 'Guarde Only One Bullet para logo depois de uma badalada.', m: 0, p: [[50, 45, 'Black Barrel', 'boss', 'd']] }],
		chefes: new Map([
			[30979, { papel: 'O outro atirador', fases: [60], resumo: 'Tudo o que ele faz avisa antes. Ganha quem lê o aviso e não para de atirar.', golpes: [
				['Tiro em linha', 'Um risco atravessa o convés e tira 70%.', 'Dê dois passos para o lado.', 2],
				['Meio-dia', 'Fora dos círculos claros, 70% da vida.', 'Corra para um deles.', 2],
				['Coronhada e salva', 'De 6% a 20% da vida, conforme o grau.', 'Resistência a Undead e a chefe reduz; a salva é Water.', 1]] }],
			[30981, { papel: 'Alvo', resumo: 'Não anda nem ataca.', golpes: [['Isca', 'Só existe para gastar o seu tempo.', 'Derrube antes do prazo.', 0]] }]]),
	},
	91006: {
		frase: 'Dois samurais, uma sombra só. Eles caem juntos, ou não caem.',
		nomes: { onda: 'Lua cheia', gemeas: ['Tsukikage', 'Hikage'] },
		mapas: [['dg_lantern', 'Praça da lua', 200, 84, 76, 44]],
		historia: ['Tsukikage luta quando a lua some. Hikage, quando ela volta. Nesta noite a lua não decidiu.',
			'Só um Shinkiro ou uma Shiranui entra: é preciso saber estar em dois lugares.'],
		etapas: [
			{ t: 'Sombras do duelo', fazer: 'Derrote as ondas', d: 'Duas levas de sombras chegam pelos cantos da praça.', dica: 'Junte todas no meio.', m: 0, p: [[106, 87, 'Você chega aqui', 'go', 'd'], [97, 108, 'Sombras', 'mob', 'l'], [115, 108, 'Sombras', 'mob', 'r'], [97, 89, 'Sombras', 'mob', 'l'], [115, 89, 'Sombras', 'mob', 'r']] },
			{ t: 'O que um sente', fazer: 'Leve os dois a 50%', boss: 1, d: 'Cada um tem metade da vida. Se um ficar bem mais ferido que o outro, ele se protege até o irmão alcançar.', dica: 'O painel diz em quem bater. Habilidade em área fere os dois.', m: 0, p: [[101, 98, 'Tsukikage', 'boss', 'l'], [111, 98, 'Hikage', 'boss', 'r']] },
			{ t: 'No mesmo passo', fazer: 'Derrube os dois juntos', boss: 1, d: 'Quando um cai de joelhos, você tem de 10 a 14 segundos para derrubar o outro. Senão, ele se levanta com 12% da vida.', dica: 'Desça os dois por igual e guarde o golpe forte para o fim.', m: 0, p: [[101, 98, 'Tsukikage', 'boss', 'l'], [111, 98, 'Hikage', 'boss', 'r']] }],
		chefes: new Map([
			[30982, { papel: 'A lua que some', fases: [50], resumo: 'Elemento Dark: ataque com Holy.', golpes: [
				['Vida dividida', 'O mais ferido se protege até o outro alcançar.', 'Troque de alvo quando o painel avisar.', 1],
				['Corte longo', 'Um risco atravessa a praça e tira 70%.', 'Dê dois passos para o lado.', 2],
				['Lâmina', 'Cada um bate a cada 3 s: de 4% a 12% da vida, conforme o grau.', 'Resistência a DemiHuman e a chefe reduz.', 1]] }],
			[30983, { papel: 'A lua que volta', fases: [50], resumo: 'Elemento Holy: ataque com Dark.', golpes: [
				['Levantar o irmão', 'Se só um cair, o outro o levanta.', 'Derrube os dois dentro do prazo.', 1],
				['Brasa de luar', 'No fim, um círculo explode e tira 80%.', 'Saia antes de encher.', 2]] }]]),
	},
	91007: {
		frase: 'As sementes andam, e ela come. Não deixe o jantar chegar.',
		nomes: { onda: 'Pólen', chegou: 'Uma semente chegou ao centro!', ajudante: 'Derrube a semente antes que alimente Tanith', ajudantes: 'Derrube as {n} sementes antes que alimentem Tanith' },
		mapas: [['dg_grove', 'Clareira das pontes', 200, 34, 32, 136]],
		historia: ['Tanith foi plantada para dar sombra. Deu, e depois quis mais.',
			'Só um Biolo entra: contra um jardim, leva-se outro jardim.'],
		etapas: [
			{ t: 'Sementes a caminho', fazer: 'Derrube as sementes antes que cheguem', d: 'Elas vêm pelas pontes do norte e do sul, sem lutar. Cada uma que chega ao centro tira de 22% a 30% da sua vida.', dica: 'As suas plantas e áreas no fim de cada ponte seguram as duas pontas.', m: 0, p: [[100, 90, 'Você chega aqui', 'go', 'r'], [100, 132, 'Ponte norte', 'mob', 'r'], [100, 68, 'Ponte sul', 'mob', 'r']] },
			{ t: 'O jardim com fome', fazer: 'Leve Tanith a 50%', boss: 1, d: 'As sementes agora correm até ela. Cada uma que encosta devolve de 1% a 2% da vida.', dica: 'Fique entre ela e a ponte de onde vem mais semente.', m: 0, p: [[100, 104, 'Tanith', 'boss'], [100, 132, 'Sementes', 'mob', 'r'], [100, 68, 'Sementes', 'mob', 'r']] },
			{ t: 'Até o chão', fazer: 'Derrote Tanith', boss: 1, d: 'Vem também uma nuvem de pólen na clareira toda, a cada 12 segundos.', dica: 'Poção antes do pólen, sementes depois.', m: 0, p: [[100, 104, 'Tanith', 'boss']] }],
		chefes: new Map([[30985, { papel: 'O jardim que come', fases: [50], resumo: 'Sem as sementes, a vida dela só desce.', golpes: [
			['Colheita', 'De duas a quatro sementes correm até ela e a curam.', 'Derrube antes que encostem.', 2],
			['Broto', 'Um círculo enche, explode e tira 80%.', 'Saia antes de encher.', 2],
			['Raiz e pólen', 'De 6% a 20% da vida, conforme o grau.', 'Resistência a Plant e a chefe reduz; o pólen é Wind.', 1]] }]]),
	},
	91008: {
		frase: 'Um coro sem voz e uma música que só se ouve com os pés.',
		nomes: { onda: 'Nota falsa' },
		mapas: [['dg_stage', 'O salão', 100, 24, 24, 52]],
		historia: ['Shirahime cantou tão alto que o mundo ficou mudo por um instante. Ela gostou do instante.',
			'Só um Troubadour ou uma Trouvere entra: o compasso não se ensina a quem não o tem.'],
		etapas: [
			{ t: 'O coro mudo', fazer: 'Derrote as ondas', d: 'Duas levas de coristas chegam pelos cantos.', dica: 'Traga todas para o meio.', m: 0, p: [[50, 34, 'Você chega aqui', 'go', 'd'], [34, 66, 'Coristas', 'mob', 'r'], [66, 66, 'Coristas', 'mob', 'l'], [34, 34, 'Coristas', 'mob', 'r'], [66, 34, 'Coristas', 'mob', 'l']] },
			{ t: 'O compasso', fazer: 'Leve o chefe a 55%', boss: 1, d: 'Placas acendem numa ordem, de 3 a 5. Depois o salão explode no ritmo, e só a placa da vez é segura.', dica: 'Repita a ordem como uma melodia. Entre uma nota e outra, dá tempo de atirar.', m: 0, p: [[42, 58, 'Placa', 'go', 'l'], [58, 58, 'Placa', 'go', 'r'], [42, 42, 'Placa', 'go', 'l'], [58, 42, 'Placa', 'go', 'r'], [50, 60, 'Placa', 'go', 'u'], [50, 40, 'Placa', 'go', 'd'], [50, 50, 'Shirahime', 'boss']] },
			{ t: 'Do começo', fazer: 'Derrote Shirahime', boss: 1, d: 'O compasso continua, com lanças que riscam o salão e uma nota falsa a cada 12 segundos.', dica: 'As lanças nunca vêm no meio do compasso.', m: 0, p: [[50, 50, 'Shirahime', 'boss']] }],
		chefes: new Map([[30987, { papel: 'A soprano sem som', fases: [55], resumo: 'Quem acerta o compasso quase não apanha.', golpes: [
			['Compasso', 'Fora da placa da vez, 75% da vida.', 'Ande na ordem em que acenderam.', 2],
			['Agudo', 'Riscos atravessam o salão e tiram 70%.', 'Dê dois passos para o lado.', 2],
			['Leque e nota falsa', 'De 6% a 20% da vida, conforme o grau.', 'Resistência a DemiHuman e a chefe reduz; a nota é Wind.', 1]] }]]),
	},
	91009: {
		frase: 'Ele não pisca. Passe por onde o olhar acabou de passar.',
		nomes: { onda: 'Clarão do olho' },
		mapas: [['dg_clock', 'Salão do olho', 100, 8, 8, 84]],
		historia: ['Argus foi posto no centro para vigiar uma porta. A porta caiu há séculos, e ninguém o avisou.',
			'Só um Shadow Cross entra: o resto do mundo ele já viu chegar.'],
		etapas: [
			{ t: 'Guardas cegos', fazer: 'Derrote as ondas', d: 'Duas levas de guardas chegam pelos quatro lados.', dica: 'Junte e corte em área.', m: 0, p: [[50, 33, 'Você chega aqui', 'go', 'd'], [50, 72, 'Guardas', 'mob'], [72, 50, 'Guardas', 'mob', 'u'], [50, 28, 'Guardas', 'mob'], [28, 50, 'Guardas', 'mob', 'u']] },
			{ t: 'O olhar', fazer: 'Leve Argus a 60%', boss: 1, d: 'Ele fica parado no centro. O olhar é pintado no chão: fatias que giram e explodem, uma depois da outra.', dica: 'Ande colado nele, logo atrás do olhar. Perto do centro o giro é curto.', m: 0, p: [[50, 50, 'Argus', 'boss']] },
			{ t: 'A guarda', fazer: 'Quebre o escudo ou entre no círculo claro', boss: 1, d: 'Argus fecha os braços e prepara um golpe que mata. Você tem 22 segundos para quebrar a guarda.', dica: 'Não vai dar tempo? O círculo claro ao norte salva.', m: 0, p: [[50, 66, 'Círculo claro', 'go', 'u'], [50, 50, 'Argus', 'boss', 'd']] },
			{ t: 'Uma última vez', fazer: 'Derrote Argus', boss: 1, d: 'O olhar volta, com círculos no chão e um clarão a cada 12 segundos.', dica: 'Primeiro o olhar, depois o círculo: eles nunca vêm juntos.', m: 0, p: [[50, 50, 'Argus', 'boss']] }],
		chefes: new Map([[30989, { papel: 'O vigia', fases: [60], resumo: 'Não sai do lugar. Colado nele é onde se luta melhor.', golpes: [
			['O olhar', 'Fatias explodem em sequência, girando. 55% cada.', 'Fique logo atrás dele.', 2],
			['Guarda', 'Se o escudo não quebrar, mata quem estiver fora do círculo claro.', 'Tudo no escudo, ou corra.', 2],
			['Lágrima', 'No fim, um círculo explode e tira 80%.', 'Saia antes de encher.', 2],
			['Foice e clarão', 'De 6% a 20% da vida, conforme o grau.', 'Resistência a Demon e a chefe reduz; o clarão é Dark.', 1]] }]]),
	},
	91010: {
		frase: 'De longe, nada chega nele. Encoste, aguente e conte até mil.',
		nomes: { onda: 'Penitência', selo: 'Quebre o selo marcado' },
		mapas: [['demonspace', 'Salão da penitência', 160, 45, 34, 62]],
		historia: ['Kragg fez um voto: só respeita quem bate de perto. O voto virou pele.',
			'Só um Inquisitor entra. Quem não luta com as mãos fala outra língua.'],
		etapas: [
			{ t: 'Os noviços', fazer: 'Derrote as ondas', d: 'Duas levas de noviços machucados vêm dos quatro cantos.', dica: 'Deixe que cheguem: é para isso que serve o punho.', m: 0, p: [[76, 53, 'Você chega aqui', 'go', 'd'], [58, 82, 'Noviços', 'mob'], [94, 82, 'Noviços', 'mob'], [58, 45, 'Noviços', 'mob'], [94, 45, 'Noviços', 'mob']] },
			{ t: 'O voto', fazer: 'Leve Kragg a 55%', boss: 1, d: 'Um círculo azul anda com ele. Só o golpe de quem está dentro, a até 3 células, vale alguma coisa.', dica: 'Não recue sem motivo: fora do círculo você só apanha.', m: 0, p: [[76, 64, 'Kragg', 'boss']] },
			{ t: 'Três selos', fazer: 'Quebre o selo marcado', boss: 1, d: 'Ele se protege, e três selos surgem. Só o marcado no chão recebe dano, um de cada vez.', dica: 'Se o tempo acabar, o salão explode e os três voltam.', m: 0, p: [[76, 76, 'Selo', 'mob', 'u'], [87, 64, 'Selo', 'mob', 'd'], [65, 64, 'Selo', 'mob', 'd']] },
			{ t: 'Mil', fazer: 'Derrote Kragg', boss: 1, d: 'O círculo azul volta, agora com brasas no chão e uma onda a cada 12 segundos.', dica: 'Saia da brasa pelo lado que continua dentro do azul.', m: 0, p: [[76, 64, 'Kragg', 'boss']] }],
		chefes: new Map([
			[30991, { papel: 'O penitente', fases: [55], resumo: 'Parece injusto até você perceber que ele também não foge.', golpes: [
				['Pele de voto', 'Golpe de fora do círculo azul não vale nada.', 'Cole nele.', 1],
				['Brasa', 'Um círculo enche, explode e tira 80%.', 'Dê um passo, sem sair do azul.', 2],
				['Punho e onda', 'De 6% a 20% da vida, conforme o grau.', 'Resistência a Brute e a chefe reduz; a onda é Earth.', 1]] }],
			[30993, { papel: 'Selo', resumo: 'Não anda nem ataca.', golpes: [['Ordem', 'Só o marcado recebe dano.', 'Siga a marca no chão.', 0]] }]]),
	},
	91011: {
		frase: 'Ele só sabe correr em frente. Deixe a parede fazer a sua parte.',
		nomes: { onda: 'Bafo do dragão' },
		mapas: [['dg_sand', 'Arena de areia', 300, 118, 119, 64]],
		historia: ['Vermithrax carregou contra exércitos, muralhas e uma vez contra o mar. O mar recuou.',
			'Só um Dragon Knight entra: é uma conversa entre dois que nunca aprenderam a parar.'],
		etapas: [
			{ t: 'A cavalaria', fazer: 'Derrote as ondas', d: 'Duas levas de corcéis em fúria vêm dos cantos da arena.', dica: 'Espere no centro e varra todos.', m: 0, p: [[150, 137, 'Você chega aqui', 'go', 'd'], [136, 164, 'Corcéis', 'mob', 'l'], [164, 164, 'Corcéis', 'mob', 'r'], [136, 138, 'Corcéis', 'mob', 'l'], [164, 138, 'Corcéis', 'mob', 'r']] },
			{ t: 'A carga', fazer: 'Leve Vermithrax a 55%', boss: 1, d: 'Ele risca o chão e dispara até a parede. Em pé, o seu golpe vale metade. Batido na parede, vale o dobro por 3 a 4 segundos.', dica: 'Fique perto da parede oposta: a corrida dele acaba onde você já está.', m: 0, p: [[150, 151, 'Vermithrax', 'boss']] },
			{ t: 'Sem freio', fazer: 'Derrote Vermithrax', boss: 1, d: 'As cargas continuam, com círculos no chão e o bafo do dragão a cada 12 segundos.', dica: 'Guarde a habilidade mais forte para a parede.', m: 0, p: [[150, 151, 'Vermithrax', 'boss']] }],
		chefes: new Map([[30994, { papel: 'O que não desvia', fases: [55], resumo: 'Toda a luta é uma pergunta: onde ele vai bater?', golpes: [
			['Carga', 'Atravessa a arena em linha reta e tira 70%.', 'Saia da faixa e siga até a parede.', 2],
			['Brasa', 'No fim, um círculo explode e tira 80%.', 'Saia antes de encher.', 2],
			['Mordida e bafo', 'De 6% a 20% da vida, conforme o grau.', 'Resistência a Dragon e a chefe reduz; o bafo é Dark.', 1]] }]]),
	},
	91012: {
		frase: 'O golpe não é para você. É para o portão, e você está na frente.',
		nomes: { onda: 'Vento gelado', coracao: 'O portão', chegou: 'O portão levou o golpe!', ajudante: 'Derrube o Raider antes que chegue ao portão', ajudantes: 'Derrube os {n} Raiders antes que cheguem ao portão' },
		mapas: [['dg_storm', 'A ilha do portão', 200, 68, 73, 62]],
		historia: ['O portão é velho, torto e não protege mais nada. Mesmo assim, ninguém nunca passou por ele.',
			'Só um Imperial Guard entra: outro teria a ideia razoável de sair da frente.'],
		etapas: [
			{ t: 'Os primeiros', fazer: 'Proteja o portão', d: 'Raiders vêm do leste, do oeste e do norte até o portão. Eles não lutam: cada um que chega tira 1 da vida dele.', dica: 'O portão tem de 32 (grau I) a 10 (grau V) de vida para a luta inteira. Fique perto dele e derrube quem estiver mais próximo.', m: 0, p: [[99, 84, 'O portão', 'loot', 'd'], [79, 104, 'Raiders', 'mob', 'u'], [119, 104, 'Raiders', 'mob', 'u'], [99, 124, 'Raiders', 'mob', 'u']] },
			{ t: 'No caminho', fazer: 'Leve Hrym a 50%', boss: 1, d: 'Uma faixa azul liga Hrym ao portão. Se alguém estiver nela na hora do golpe, segura por ele: 40% da vida, que o equipamento reduz. Se não, o portão perde 2.', dica: 'Fique sempre entre os dois. Escudo e resistência a chefe valem muito aqui.', m: 0, p: [[99, 110, 'Hrym', 'boss', 'u'], [99, 84, 'O portão', 'loot', 'd']] },
			{ t: 'Você e ele', fazer: 'Derrote Hrym', boss: 1, d: 'As faixas continuam, Raiders correm até o portão e um vento gelado atinge a ilha a cada 12 segundos.', dica: 'Raider perto do portão vem antes do chefe. A faixa azul vem antes de tudo.', m: 0, p: [[99, 110, 'Hrym', 'boss', 'u'], [99, 84, 'O portão', 'loot', 'd'], [79, 104, 'Raiders', 'mob', 'u'], [119, 104, 'Raiders', 'mob', 'u']] }],
		chefes: new Map([[30996, { papel: 'O quebrador de portões', fases: [50], resumo: 'Perder o portão é perder a Provação, mesmo de pé.', golpes: [
			['Aríete', 'O golpe vai no portão: 2 de vida, se ninguém segurar.', 'Fique na faixa azul.', 2],
			['Saque', 'Raiders correm até o portão.', 'Derrube antes que cheguem.', 2],
			['Martelo e vento', 'De 6% a 20% da vida, conforme o grau.', 'Resistência a Formless e a chefe reduz; o vento é Water.', 1]] }]]),
	},
	91013: {
		frase: 'Uma máquina feita de sobras. Desmonte o que dói primeiro.',
		nomes: { onda: 'Vapor', selo: 'Desmonte as três peças' },
		mapas: [['dg_vein', 'A oficina', 200, 99, 11, 50]],
		historia: ['Alguém pediu um guarda para a oficina e só deu sucata para construir. O construtor levou para o lado pessoal.',
			'Só um Meister entra: ele reconhece as próprias ferramentas.'],
		etapas: [
			{ t: 'Drones soltos', fazer: 'Derrote as ondas', d: 'Duas levas de drones saem das galerias.', dica: 'Machado em área, no meio do salão.', m: 0, p: [[124, 22, 'Você chega aqui', 'go', 'r'], [109, 50, 'Drones', 'mob', 'r'], [139, 50, 'Drones', 'mob', 'l'], [109, 21, 'Drones', 'mob', 'u'], [139, 21, 'Drones', 'mob', 'u']] },
			{ t: 'Três peças', fazer: 'Desmonte as três peças', boss: 1, d: 'O Drill Arm solta lanças, o Furnace Arm solta brasas e o Pressure Core solta vapor na sala toda. Cada peça que cai desliga o golpe dela.', dica: 'Escolha pelo que mais incomoda. Com pouca vida, comece pelo Pressure Core.', m: 0, p: [[113, 42, 'Drill Arm: lanças', 'mob', 'u'], [135, 42, 'Furnace Arm: brasas', 'mob', 'u'], [124, 24, 'Pressure Core: vapor', 'mob', 'd'], [124, 36, 'Colossus', 'boss']] },
			{ t: 'Sem braços', fazer: 'Leve o Colossus a 45%', boss: 1, d: 'Só sobraram brasas e o golpe comum.', dica: 'É a hora de usar tudo.', m: 0, p: [[124, 36, 'Colossus', 'boss']] },
			{ t: 'Peças repostas', fazer: 'Desmonte as três peças', boss: 1, d: 'As três voltam. Agora o Furnace Arm solta várias brasas de uma vez.', dica: 'Desta vez, o Furnace Arm costuma ser o primeiro.', m: 0, p: [[113, 42, 'Drill Arm: lanças', 'mob', 'u'], [135, 42, 'Furnace Arm: chuva', 'mob', 'u'], [124, 24, 'Pressure Core: vapor', 'mob', 'd']] },
			{ t: 'Não desligue', fazer: 'Derrote o Scrap Colossus', boss: 1, d: 'Ele usa o que sobrou: lanças, golpe e vapor a cada 12 segundos.', dica: 'Nada aqui é novo. Só não pare de bater.', m: 0, p: [[124, 36, 'Colossus', 'boss']] }],
		chefes: new Map([
			[30963, { papel: 'O guarda de sucata', fases: [45], resumo: 'Sem as peças, é só uma lata grande.', golpes: [
				['Lança e brasa', 'Riscos tiram 70%, círculos tiram 80%.', 'Saia do que estiver pintado.', 2],
				['Prensa e vapor', 'De 6% a 20% da vida, conforme o grau.', 'Resistência a Formless e a chefe reduz; o vapor é Fire.', 1]] }],
			[30964, { papel: 'Peça: lanças', resumo: 'Enquanto existe, riscos cruzam a oficina.', golpes: [['Broca', 'Riscos de 70% da vida.', 'Derrube para desligar.', 2]] }],
			[30965, { papel: 'Peça: brasas', resumo: 'Enquanto existe, círculos explodem no chão.', golpes: [['Fornalha', 'Círculos de 80% da vida.', 'Derrube para desligar.', 2]] }],
			[30966, { papel: 'Peça: vapor', resumo: 'Enquanto existe, a sala toda perde vida a cada 12 s.', golpes: [['Pressão', 'De 6% a 20% da vida.', 'Derrube para desligar.', 1]] }]]),
	},
	91014: {
		frase: 'Cinco rostos iguais. Quatro mentem, e o quinto também, mas sangra.',
		nomes: { onda: 'Risada' },
		mapas: [['dg_nine', 'Arena dos espelhos', 200, 76, 76, 46]],
		historia: ['Ninguém sabe como ele era. Quem descobriu já estava usando o mesmo rosto.',
			'Só um Abyss Chaser entra: para pegar um ladrão de rostos, outro.'],
		etapas: [
			{ t: 'Os criados', fazer: 'Derrote as ondas', d: 'Duas levas de criados mascarados chegam pelos cantos.', dica: 'Estes são de verdade: bata sem medo.', m: 0, p: [[99, 88, 'Você chega aqui', 'go', 'd'], [88, 110, 'Criados', 'mob', 'l'], [110, 110, 'Criados', 'mob', 'r'], [88, 88, 'Criados', 'mob', 'l'], [110, 88, 'Criados', 'mob', 'r']] },
			{ t: 'Cinco iguais', fazer: 'Leve o chefe a 50%', boss: 1, d: 'Ele e quatro cópias trocam de lugar. O verdadeiro aparece marcado por uns 2 segundos, e depois ninguém anda até a próxima troca.', dica: 'Decore o lugar. Bater numa cópia não fere ninguém, só você: 8% da vida.', m: 0, p: [[99, 99, 'The Face', 'boss']] },
			{ t: 'De verdade', fazer: 'Derrote The Face of No One', boss: 1, d: 'As trocas ficam mais rápidas, com brasas no chão e uma risada a cada 12 segundos.', dica: 'Perdeu a conta? Espere a próxima troca: ela vem em 12 a 16 segundos.', m: 0, p: [[99, 99, 'The Face', 'boss']] }],
		chefes: new Map([[30968, { papel: 'Ninguém', fases: [50], resumo: 'Uma luta de olho, não de força.', golpes: [
			['Troca de rostos', 'Cinco iguais, um verdadeiro. Errar custa 8% da vida.', 'Olhe a marca no chão.', 1],
			['Brasa', 'No fim, um círculo explode e tira 80%.', 'Saia antes de encher.', 2],
			['Lâmina e risada', 'De 6% a 20% da vida, conforme o grau.', 'Resistência a Demon e a chefe reduz; a risada é Dark.', 1]] }]]),
	},
	91015: {
		frase: 'Quatro terras e um rei que pisa em todas. Leve-o para a que dói.',
		nomes: { onda: 'Tremor' },
		mapas: [['dg_star', 'As quatro terras', 200, 48, 42, 102, 10]],
		historia: ['Ra-Kheper nasceu do barro, do fogo, do rio e do vento, nessa ordem. Ele deve um favor a cada um, e não paga.',
			'Só um Elemental Master entra: é preciso falar com as quatro.'],
		etapas: [
			{ t: 'Os coveiros', fazer: 'Derrote as ondas', d: 'Duas levas de Tomb Keepers chegam pelos cantos.', dica: 'Uma área grande no centro resolve.', m: 0, p: [[99, 74, 'Você chega aqui', 'go', 'd'], [76, 106, 'Keepers', 'mob', 'u'], [120, 108, 'Keepers', 'mob', 'u'], [84, 72, 'Keepers', 'mob', 'l'], [114, 70, 'Keepers', 'mob', 'r']] },
			{ t: 'A terra certa', fazer: 'Leve Ra-Kheper a 50%', boss: 1, d: 'Um terreno acende num dos quatro lugares. Dentro dele, o chefe recebe o dano inteiro e ganha aquele elemento. Fora, só um quinto.', dica: 'Fique no centro do terreno e espere: ele vem. Water pede Wind, Earth pede Fire, Fire pede Water, Wind pede Earth.', m: 0, p: [[82, 92, 'Terreno', 'go', 'l'], [116, 92, 'Terreno', 'go', 'r'], [99, 108, 'Terreno', 'go', 'u'], [99, 76, 'Terreno', 'go', 'd'], [99, 92, 'Ra-Kheper', 'boss']] },
			{ t: 'O dono de todas', fazer: 'Derrote Ra-Kheper', boss: 1, d: 'O terreno continua mudando, com brasas no chão e um tremor a cada 12 segundos.', dica: 'Saia da brasa sem deixar o terreno: ele é grande.', m: 0, p: [[99, 92, 'Ra-Kheper', 'boss']] }],
		chefes: new Map([[30953, { papel: 'O rei das quatro terras', fases: [50], resumo: 'O lugar dele decide o seu dano.', golpes: [
			['Terreno', 'Fora do terreno aceso, seu golpe vale um quinto.', 'Traga-o para dentro.', 1],
			['Brasa', 'No fim, um círculo explode e tira 80%.', 'Saia antes de encher.', 2],
			['Cetro e tremor', 'De 6% a 20% da vida, conforme o grau.', 'Resistência a DemiHuman e a chefe reduz; o tremor é Earth.', 1]] }]]),
	},
	91016: {
		frase: 'Cada alma que ele solta quer voltar. Seja a porta de saída.',
		nomes: { onda: 'Lamento', ajudante: 'Derrube a alma perdida antes que chegue a Tsukuyo', ajudantes: 'Derrube as {n} almas perdidas antes que cheguem a Tsukuyo' },
		mapas: [['dg_lantern', 'Praça da lua', 200, 84, 76, 44]],
		historia: ['Tsukuyo juntou cem almas perdidas para levar para casa. No caminho, começou a gostar da companhia.',
			'Só um Soul Ascetic entra: alguém precisa saber para onde mandá-las.'],
		etapas: [
			{ t: 'As primeiras', fazer: 'Derrote as ondas', d: 'Duas levas de almas perdidas chegam pelos cantos.', dica: 'Talismãs em área, no meio da praça.', m: 0, p: [[106, 87, 'Você chega aqui', 'go', 'd'], [97, 108, 'Almas', 'mob', 'l'], [115, 108, 'Almas', 'mob', 'r'], [97, 89, 'Almas', 'mob', 'l'], [115, 89, 'Almas', 'mob', 'r']] },
			{ t: 'A pastora', fazer: 'Leve Tsukuyo a 50%', boss: 1, d: 'Almas correm até ela para curá-la. Cada uma que você derruba deixa uma luz no chão por 7 a 9 segundos. Passe por cima: cura 6% da sua vida. Se ninguém pegar, volta para ela.', dica: 'Derrube, recolha e volte a bater.', m: 0, p: [[106, 98, 'Tsukuyo', 'boss'], [95, 108, 'Almas', 'mob', 'l'], [117, 108, 'Almas', 'mob', 'r'], [95, 88, 'Almas', 'mob', 'l'], [117, 88, 'Almas', 'mob', 'r']] },
			{ t: 'Cem', fazer: 'Derrote Tsukuyo', boss: 1, d: 'Agora com brasas no chão e um lamento a cada 12 segundos.', dica: 'As luzes no chão são a sua cura: não deixe nenhuma para trás.', m: 0, p: [[106, 98, 'Tsukuyo', 'boss']] }],
		chefes: new Map([[30955, { papel: 'A pastora de almas', fases: [50], resumo: 'Sem as almas, a vida dela não volta.', golpes: [
			['Chamado', 'De duas a quatro almas correm até ela e a curam.', 'Derrube antes que encostem.', 2],
			['Luz perdida', 'Alma no chão que ninguém pega volta para ela.', 'Passe por cima.', 1],
			['Brasa', 'No fim, um círculo explode e tira 80%.', 'Saia antes de encher.', 2],
			['Sino e lamento', 'De 6% a 20% da vida, conforme o grau.', 'Resistência a Demon e a chefe reduz; o lamento é Dark.', 1]] }]]),
	},
	91017: {
		frase: 'Montanha, mar e raiz. Os velhos acordam um de cada vez, de mau humor.',
		nomes: { onda: 'Suspiro dos velhos' },
		mapas: [['dg_grove', 'Clareira das pontes', 200, 34, 32, 136]],
		historia: ['Antes de haver bosque, havia três: um que subia, um que descia e um que ficava. Brigaram, e o mundo coube no meio.',
			'Só um Spirit Handler entra. Os outros eles não escutam.'],
		etapas: [
			{ t: 'Fogos inquietos', fazer: 'Derrote as ondas', d: 'Duas levas de fogos-fátuos chegam pelas quatro pontes.', dica: 'Espere no centro.', m: 0, p: [[100, 90, 'Você chega aqui', 'go', 'r'], [100, 140, 'Fogos', 'mob', 'r'], [140, 98, 'Fogos', 'mob', 'u'], [100, 56, 'Fogos', 'mob', 'r'], [60, 98, 'Fogos', 'mob', 'u']] },
			{ t: 'O velho da montanha', fazer: 'Derrote Old Stripe', boss: 1, d: 'Um círculo claro acende num de três lugares. Só de dentro dele o seu golpe vale, e ficar fora quando apaga dói.', dica: 'Entre no círculo e espere: ele vem até você. Elemento Fire: Water fere mais.', m: 0, p: [[91, 98, 'Lugar', 'go', 'l'], [109, 98, 'Lugar', 'go', 'r'], [100, 110, 'Lugar', 'go', 'u'], [100, 104, 'Old Stripe', 'boss', 'd']] },
			{ t: 'O velho do mar', fazer: 'Derrote Old Shell', boss: 1, d: 'A mesma regra, e agora caem brasas dentro e fora do círculo.', dica: 'O círculo é grande: saia da brasa sem deixá-lo. Elemento Water: Wind fere mais.', m: 0, p: [[100, 104, 'Old Shell', 'boss', 'd'], [91, 98, 'Lugar', 'go', 'l'], [109, 98, 'Lugar', 'go', 'r'], [100, 110, 'Lugar', 'go', 'u']] },
			{ t: 'O velho da raiz', fazer: 'Derrote Old Root', boss: 1, d: 'O mais forte dos três. Lanças riscam a clareira, e um suspiro atinge tudo a cada 12 segundos.', dica: 'É Neutral: qualquer elemento serve, menos Ghost.', m: 0, p: [[100, 104, 'Old Root', 'boss', 'd'], [91, 98, 'Lugar', 'go', 'l'], [109, 98, 'Lugar', 'go', 'r'], [100, 110, 'Lugar', 'go', 'u']] }],
		chefes: new Map([
			[30957, { papel: 'O que sobe', resumo: 'Ele não desce. Você sobe.', golpes: [['Lugar certo', 'Fora do círculo claro, o golpe não vale; quando apaga, de 35% a 65% da vida.', 'Lute lá dentro.', 2], ['Patada', 'De 6% a 20% da vida, conforme o grau.', 'Resistência a Brute e a chefe reduz.', 1]] }],
			[30958, { papel: 'O que desce', resumo: 'Devagar, e com brasas.', golpes: [['Espuma', 'Um círculo explode e tira 80%.', 'Dê um passo, sem sair do claro.', 2], ['Casco', 'De 6% a 20% da vida, conforme o grau.', 'Resistência a Brute e a chefe reduz.', 1]] }],
			[30959, { papel: 'O que fica', resumo: 'Tudo volta para ele.', golpes: [['Raiz', 'Riscos atravessam a clareira e tiram 70%.', 'Dê dois passos para o lado.', 2], ['Totem e suspiro', 'De 6% a 20% da vida, conforme o grau.', 'Resistência a Demon e a chefe reduz; o suspiro é Wind.', 1]] }]]),
	},
	91018: {
		frase: 'Cinco questões, nenhuma de múltipla escolha. Boa sorte, novato.',
		nomes: { onda: 'Tempo esgotando', selo: 'Destranque as quatro respostas' },
		mapas: [['dg_clock', 'Sala da prova', 100, 8, 8, 84]],
		historia: ['The Examiner reprovou todos os que tentaram. Guarda as provas numa gaveta e relê quando está triste.',
			'Só um Hyper Novice entra: é o único que ainda acredita que dá para passar. De espada ou de cajado, tanto faz.'],
		etapas: [
			{ t: 'Primeira: quem é você?', fazer: 'Derrote os fiscais', d: 'Uma leva de fiscais chega pelos quatro lados.', dica: 'Junte todos e resolva de uma vez.', m: 0, p: [[50, 33, 'Você chega aqui', 'go', 'd'], [50, 72, 'Fiscais', 'mob'], [72, 50, 'Fiscais', 'mob', 'u'], [50, 28, 'Fiscais', 'mob'], [28, 50, 'Fiscais', 'mob', 'u']] },
			{ t: 'Segunda: que horas são?', fazer: 'Corra para a hora certa', boss: 1, d: 'Doze círculos, e o painel diz a hora. Só o dela é seguro. São de 2 a 4 perguntas.', dica: '12 fica no norte, 3 no leste, 6 no sul e 9 no oeste.', m: 0, p: [[50, 63, '12', 'go', 'u'], [63, 50, '3', 'go', 'r'], [50, 37, '6', 'go', 'd'], [37, 50, '9', 'go', 'l']] },
			{ t: 'Terceira: as respostas', fazer: 'Destranque as quatro respostas', boss: 1, d: 'Quatro cristais trancados, em qualquer ordem, dentro do prazo.', dica: 'Estão perto uns dos outros: do centro, todos ficam ao alcance.', m: 0, p: [[42, 58, 'Resposta', 'mob', 'l'], [58, 58, 'Resposta', 'mob', 'r'], [42, 42, 'Resposta', 'mob', 'l'], [58, 42, 'Resposta', 'mob', 'r']] },
			{ t: 'Quarta: o raciocínio', fazer: 'Leve o Examiner a 50%', boss: 1, d: 'Dois ou três ponteiros giram pela sala, em fatias que explodem em sequência.', dica: 'Ande logo atrás de um deles, perto do centro.', m: 0, p: [[50, 50, 'The Examiner', 'boss']] },
			{ t: 'Quinta: tudo de novo', fazer: 'Derrote The Examiner', boss: 1, d: 'Placas acendem numa ordem e o salão explode no mesmo ritmo. Entre uma e outra, brasas. A cada 12 segundos, o tempo esgotando fere a sala toda.', dica: 'Não é força, é atenção. Repita a ordem com calma.', m: 0, p: [[50, 59, 'Placa', 'go', 'u'], [59, 50, 'Placa', 'go', 'r'], [50, 41, 'Placa', 'go', 'd'], [41, 50, 'Placa', 'go', 'l'], [57, 57, 'Placa', 'go', 'r'], [50, 50, 'The Examiner', 'boss']] }],
		chefes: new Map([
			[30945, { papel: 'O examinador', fases: [50], resumo: 'Tem um golpe de cada dungeon. Quem já viu os outros já estudou.', golpes: [
				['Que horas são?', 'Fora da hora certa, 70% da vida.', 'Leia o painel e corra.', 2],
				['Ponteiros', 'Fatias explodem em sequência. 55% cada.', 'Ande atrás de um deles.', 2],
				['Repita', 'Fora da placa da vez, 75% da vida.', 'Ande na ordem em que acenderam.', 2],
				['Régua e relógio', 'De 6% a 20% da vida, conforme o grau.', 'Resistência a Demon e a chefe reduz; o relógio é Ghost.', 1]] }],
			[30947, { papel: 'Resposta trancada', resumo: 'Não anda nem ataca.', golpes: [['Prazo', 'Se o tempo acabar, a sala explode e todas voltam.', 'Abra as quatro.', 2]] }]]),
	},
	// ---- fim 29/12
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
