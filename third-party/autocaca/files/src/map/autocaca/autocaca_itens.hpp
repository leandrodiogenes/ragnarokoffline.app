// Gerado por scripts/gen-autocaca-itens.py a partir do item_db do rAthena. Não edite à mão.
#pragma once

#include "../status.hpp"

namespace autocaca_itens {

enum : uint8 { HP = 1, SP = 2, AUTO = 4, VEL = 8, BUF = 16, EXP = 32 };
struct Row { int32 id; uint8 flags; sc_type sc; };

// Em ordem de id (busca binária).
inline const Row ROWS[] = {
	{ 500, HP | SP, SC_NONE }, // Warnut_Chocoball
	{ 501, HP | AUTO, SC_NONE }, // Red_Potion
	{ 502, HP | AUTO, SC_NONE }, // Orange_Potion
	{ 503, HP | AUTO, SC_NONE }, // Yellow_Potion
	{ 504, HP | AUTO, SC_NONE }, // White_Potion
	{ 505, SP | AUTO, SC_NONE }, // Blue_Potion
	{ 507, HP | AUTO, SC_NONE }, // Red_Herb
	{ 508, HP | AUTO, SC_NONE }, // Yellow_Herb
	{ 509, HP | AUTO, SC_NONE }, // White_Herb
	{ 510, SP | AUTO, SC_NONE }, // Blue_Herb
	{ 512, HP | AUTO, SC_NONE }, // Apple
	{ 513, HP | AUTO, SC_NONE }, // Banana
	{ 514, SP | AUTO, SC_NONE }, // Grape
	{ 515, HP | AUTO, SC_NONE }, // Carrot
	{ 516, HP | AUTO, SC_NONE }, // Sweet_Potato
	{ 517, HP | AUTO, SC_NONE }, // Meat
	{ 518, HP | SP | AUTO, SC_NONE }, // Honey
	{ 519, HP | AUTO, SC_NONE }, // Milk
	{ 520, HP | AUTO, SC_NONE }, // Leaflet_Of_Hinal
	{ 521, HP | AUTO, SC_NONE }, // Leaflet_Of_Aloe
	{ 522, HP | AUTO, SC_NONE }, // Fruit_Of_Mastela
	{ 526, HP | SP, SC_NONE }, // Royal_Jelly
	{ 528, HP, SC_NONE }, // Monster's_Feed
	{ 529, HP | AUTO, SC_NONE }, // Candy
	{ 530, HP | AUTO, SC_NONE }, // Candy_Striper
	{ 531, HP | AUTO, SC_NONE }, // Apple_Juice
	{ 532, HP | AUTO, SC_NONE }, // Banana_Juice
	{ 533, SP | AUTO, SC_NONE }, // Grape_Juice
	{ 534, HP | AUTO, SC_NONE }, // Carrot_Juice
	{ 535, HP | AUTO, SC_NONE }, // Pumpkin
	{ 537, HP, SC_NONE }, // Pet_Food
	{ 538, HP | AUTO, SC_NONE }, // Well_Baked_Cookie
	{ 539, HP | AUTO, SC_NONE }, // Piece_Of_Cake
	{ 540, HP | AUTO, SC_NONE }, // Falcon's_Feed
	{ 541, HP | AUTO, SC_NONE }, // Pecopeco's_Feed
	{ 542, HP | AUTO, SC_NONE }, // Festive_Cookie
	{ 543, HP | AUTO, SC_NONE }, // Festive_Rainbow_Cake
	{ 544, HP | AUTO, SC_NONE }, // Fish_Slice
	{ 545, HP | AUTO, SC_NONE }, // Red_Slim_Potion
	{ 546, HP | AUTO, SC_NONE }, // Yellow_Slim_Potion
	{ 547, HP | AUTO, SC_NONE }, // White_Slim_Potion
	{ 548, SP | AUTO, SC_NONE }, // Cheese
	{ 550, HP | AUTO, SC_NONE }, // Popped_Rice
	{ 551, HP | AUTO, SC_NONE }, // Shusi
	{ 552, HP | SP | AUTO, SC_NONE }, // KETUPAT
	{ 553, HP | AUTO, SC_NONE }, // Bun
	{ 555, HP | AUTO, SC_NONE }, // Rice_Cake
	{ 556, HP | AUTO, SC_NONE }, // Long_Rice_Cake
	{ 557, HP | AUTO, SC_NONE }, // Hash_Rice_Cake
	{ 558, HP | SP | AUTO, SC_NONE }, // Chocolate
	{ 559, HP | SP | AUTO, SC_NONE }, // HandMade_Chocolate
	{ 560, HP | SP | AUTO, SC_NONE }, // HandMade_Chocolate_
	{ 561, HP | SP | AUTO, SC_NONE }, // White_Chocolate
	{ 562, HP | AUTO, SC_NONE }, // Pizza
	{ 563, HP | AUTO, SC_NONE }, // Pizza_01
	{ 564, HP | AUTO, SC_NONE }, // Rice_Ball
	{ 565, HP | AUTO, SC_NONE }, // Vita500_Bottle
	{ 566, HP | SP | AUTO, SC_NONE }, // Tomyumkung
	{ 567, HP | AUTO, SC_NONE }, // Prawn
	{ 568, SP | AUTO, SC_NONE }, // Lemon
	{ 569, HP | AUTO, SC_NONE }, // Novice_Potion
	{ 570, HP | AUTO, SC_NONE }, // Lucky_Candy
	{ 571, HP | AUTO, SC_NONE }, // Lucky_Candy_Cane
	{ 572, HP | AUTO, SC_NONE }, // Lucky_Cookie
	{ 573, HP | SP | AUTO, SC_NONE }, // Chocolate_Drink
	{ 574, HP | AUTO, SC_NONE }, // Egg
	{ 575, HP | AUTO, SC_NONE }, // Piece_Of_Cake_
	{ 576, HP | SP | AUTO, SC_NONE }, // Prickly_Fruit
	{ 577, HP | AUTO, SC_NONE }, // Grain
	{ 578, SP | AUTO, SC_NONE }, // Strawberry
	{ 579, HP | AUTO, SC_NONE }, // Delicious_Fish
	{ 580, HP | AUTO, SC_NONE }, // Bread
	{ 581, HP | AUTO, SC_NONE }, // Mushroom
	{ 582, HP | SP | AUTO, SC_NONE }, // Orange
	{ 583, HP | SP | AUTO, SC_NONE }, // KETUPAT_
	{ 584, HP | AUTO, SC_NONE }, // Fish_Ball_Soup
	{ 586, HP | AUTO, SC_NONE }, // Mother's_Cake
	{ 587, HP | SP | AUTO, SC_NONE }, // Prickly_Fruit_
	{ 588, HP | AUTO, SC_NONE }, // Spaghetti
	{ 589, HP | AUTO, SC_NONE }, // Pizza_02
	{ 590, HP | AUTO, SC_NONE }, // Brezel_
	{ 591, HP | SP | AUTO, SC_NONE }, // Caviar_Pancake
	{ 592, HP | SP | AUTO, SC_NONE }, // Jam_Pancake
	{ 593, HP | SP | AUTO, SC_NONE }, // Honey_Pancake
	{ 594, HP | SP | AUTO, SC_NONE }, // Sour_Cream_Pancake
	{ 595, HP | SP | AUTO, SC_NONE }, // Mushroom_Pancake
	{ 596, SP | AUTO, SC_NONE }, // Cute_Strawberry_Choco
	{ 597, HP | AUTO, SC_NONE }, // Lovely_Choco_Tart
	{ 598, HP | AUTO, SC_NONE }, // Light_Red_Pot
	{ 599, HP | AUTO, SC_NONE }, // Light_Orange_Pot
	{ 608, HP | SP, SC_NONE }, // Seed_Of_Yggdrasil
	{ 645, VEL, SC_ASPDPOTION0 }, // Center_Potion
	{ 656, VEL, SC_ASPDPOTION1 }, // Awakening_Potion
	{ 657, VEL, SC_ASPDPOTION2 }, // Berserk_Potion
	{ 663, HP, SC_NONE }, // Korea_Rice_Cake
	{ 669, HP | SP, SC_NONE }, // Rice_Cake_Soup
	{ 680, SP, SC_NONE }, // Magical_Carnation
	{ 682, BUF, SC_ATKPOTION }, // Realgar_Wine
	{ 683, BUF, SC_MATKPOTION }, // Exorcize_Herb
	{ 684, BUF, SC_ATKPOTION }, // Durian
	{ 685, HP | SP, SC_NONE }, // RAMADAN
	{ 9610, BUF, SC_M_LIFEPOTION }, // E_Mysterious_Water
	{ 9862, EXP, SC_JEXPBOOST }, // Comp_Job_Manual50
	{ 9895, BUF, SC_INCCRI }, // DF_Abrasive
	{ 9896, BUF, SC_LIMIT_POWER_BOOSTER }, // DF_Power_Booster
	{ 9908, BUF, SC_INCREASE_MAXSP }, // DF_Mental_Potion
	{ 9909, BUF, SC_DEF_RATE }, // DF_Ex_Def_Potion
	{ 11500, HP | AUTO, SC_NONE }, // Light_Yellow_Pot
	{ 11501, HP | AUTO, SC_NONE }, // Light_White_Pot
	{ 11502, SP | AUTO, SC_NONE }, // Light_Blue_Pot
	{ 11503, HP | AUTO, SC_NONE }, // Siege_White_Potion
	{ 11504, SP | AUTO, SC_NONE }, // Siege_Blue_Potion
	{ 11505, SP | AUTO, SC_NONE }, // Iris
	{ 11506, HP | SP | AUTO, SC_NONE }, // Fanta_Orange
	{ 11507, HP | SP | AUTO, SC_NONE }, // Fanta_Grape
	{ 11508, HP | SP | AUTO, SC_NONE }, // Karada_Meguri_Tea
	{ 11509, HP | SP | AUTO, SC_NONE }, // Royal_Milk_Tea
	{ 11510, HP | SP | AUTO, SC_NONE }, // Coke_Zero
	{ 11511, HP | SP | AUTO, SC_NONE }, // Coke_No_Cal
	{ 11512, HP | SP | AUTO, SC_NONE }, // Coca_Cola
	{ 11513, HP | AUTO, SC_NONE }, // Protect_Neck_Candy
	{ 11514, HP | AUTO, SC_NONE }, // Enriched_Slim_Pot
	{ 11516, HP | AUTO, SC_NONE }, // Asai_Fruit
	{ 11517, HP | AUTO, SC_NONE }, // Puri_Potion
	{ 11518, SP | AUTO, SC_NONE }, // N_Blue_Potion
	{ 11519, HP | AUTO, SC_NONE }, // Beef_Toast
	{ 11520, SP | AUTO, SC_NONE }, // Mora_Mandarin
	{ 11521, HP | SP | AUTO, SC_NONE }, // Pingui_Berry_Juice
	{ 11522, HP | AUTO, SC_NONE }, // Red_Raffle_Sap
	{ 11523, HP | AUTO, SC_NONE }, // Yellow_Raffle_Sap
	{ 11524, HP | AUTO, SC_NONE }, // White_Raffle_Sap
	{ 11525, HP | AUTO, SC_NONE }, // Mora_Hip_Tea
	{ 11526, SP | AUTO, SC_NONE }, // Rafflecino
	{ 11527, HP | SP | AUTO, SC_NONE }, // Baklava
	{ 11528, HP | SP | AUTO, SC_NONE }, // Kanafeh
	{ 11529, HP | SP | AUTO, SC_NONE }, // MAAMOUL_
	{ 11530, HP | AUTO, SC_NONE }, // Jujube
	{ 11531, SP | AUTO, SC_NONE }, // Coffee
	{ 11532, HP | AUTO, SC_NONE }, // Nasi_Goreng
	{ 11533, HP | AUTO, SC_NONE }, // Satay
	{ 11534, HP | AUTO, SC_NONE }, // Coco_Juice
	{ 11535, SP | AUTO, SC_NONE }, // Almond_Chocolate
	{ 11538, HP | SP | AUTO, SC_NONE }, // Octupus_Leg
	{ 11539, HP | SP | AUTO, SC_NONE }, // Athale_Choco
	{ 11540, HP | SP | AUTO, SC_NONE }, // Shyai_Choco
	{ 11541, HP | SP | AUTO, SC_NONE }, // Mid_Choco
	{ 11542, HP | SP | AUTO, SC_NONE }, // Zonda_Choco
	{ 11543, HP | SP | AUTO, SC_NONE }, // Goedo_Choco
	{ 11544, HP | SP | AUTO, SC_NONE }, // Huike_Choco
	{ 11545, HP | SP | AUTO, SC_NONE }, // Rune_Choco
	{ 11546, HP | SP | AUTO, SC_NONE }, // Pope_Choco
	{ 11547, HP | SP | AUTO, SC_NONE }, // Woe_Violet_Potion
	{ 11548, HP, SC_NONE }, // Woe_White_Potion
	{ 11549, SP, SC_NONE }, // Woe_Blue_Potion
	{ 11550, HP | SP, SC_NONE }, // Pumpkin_Cake
	{ 11551, BUF, SC_STRFOOD }, // Savory_Herb_Salad
	{ 11552, BUF, SC_AGIFOOD }, // Apple_Carrot_Salad
	{ 11553, BUF, SC_VITFOOD }, // Casual_Stew
	{ 11554, BUF, SC_DEXFOOD }, // Golden_Roasted_Apple
	{ 11555, HP | AUTO, SC_NONE }, // Red_Potion_RG
	{ 11556, SP | AUTO, SC_NONE }, // Blue_Potion_RG
	{ 11557, HP | AUTO, SC_NONE }, // TE_White_Potion
	{ 11558, HP | AUTO, SC_NONE }, // TE_White_Slim_Potion
	{ 11562, HP | SP | AUTO, SC_NONE }, // Pie_Fruit
	{ 11565, HP | AUTO, SC_NONE }, // White_Potion_B
	{ 11566, HP | AUTO, SC_NONE }, // Yellow_Potion_B
	{ 11567, HP | AUTO, SC_NONE }, // Novice_Potion_B
	{ 11568, HP | AUTO, SC_NONE }, // Red_Slim_Potion_B
	{ 11569, HP | AUTO, SC_NONE }, // Orange_Potion_B
	{ 11570, HP | AUTO, SC_NONE }, // Red_Potion_B
	{ 11572, SP | AUTO, SC_NONE }, // Blue_Potion_B
	{ 11573, HP | AUTO, SC_NONE }, // White_Slim_Potion_B
	{ 11574, HP | AUTO, SC_NONE }, // Yellow_Slim_Potion_B
	{ 11577, HP | AUTO, SC_NONE }, // Rice_Ball_B
	{ 11578, HP | AUTO, SC_NONE }, // Candy_Striper_B
	{ 11580, HP | AUTO, SC_NONE }, // Candy_B
	{ 11581, HP | AUTO, SC_NONE }, // Piece_Of_Cake_B
	{ 11582, HP | AUTO, SC_NONE }, // Well_Baked_Cookie_B
	{ 11583, HP | SP | AUTO, SC_NONE }, // Chocolate_Drink_B
	{ 11584, HP | SP | AUTO, SC_NONE }, // White_Chocolate_B
	{ 11585, HP | SP | AUTO, SC_NONE }, // HandMade_Chocolate_B
	{ 11586, HP | SP | AUTO, SC_NONE }, // HandMade_Chocolate_B_
	{ 11587, HP | SP | AUTO, SC_NONE }, // Chocolate_B
	{ 11588, HP | SP | AUTO, SC_NONE }, // Strawberry_
	{ 11589, HP | SP, SC_NONE }, // Iceflake
	{ 11590, HP | SP | AUTO, SC_NONE }, // Meat_Skewer5
	{ 11596, HP | AUTO, SC_NONE }, // Blood_In_Skull
	{ 11601, HP | AUTO, SC_NONE }, // Tasty_Anchovy
	{ 11602, HP | AUTO, SC_NONE }, // Nepeta_Cataria
	{ 11605, HP | AUTO, SC_NONE }, // Cookies_Bat
	{ 11606, HP | AUTO, SC_NONE }, // Light_White_Pot_
	{ 11608, HP | AUTO, SC_NONE }, // Chocolate_Egg
	{ 11609, SP | AUTO, SC_NONE }, // Yummy_Cookie_Egg
	{ 11610, HP | AUTO, SC_NONE }, // Sweet_Melon
	{ 11611, HP | AUTO, SC_NONE }, // Pop_Corn
	{ 11612, HP | AUTO, SC_NONE }, // Aromatic_Pop_Corn
	{ 11613, HP | SP, SC_NONE }, // Harvest_Cookie
	{ 11614, HP | AUTO, SC_NONE }, // Fresh_Milk
	{ 11615, HP | AUTO, SC_NONE }, // Sweet_Potato_
	{ 11616, HP | AUTO, SC_NONE }, // Yummy_Meat
	{ 11621, HP | AUTO, SC_NONE }, // High_RedPotion
	{ 11622, HP | AUTO, SC_NONE }, // High_YelloPotion
	{ 11623, HP | AUTO, SC_NONE }, // High_WhitePotion
	{ 11624, SP | AUTO, SC_NONE }, // High_BluePotion
	{ 11625, SP | AUTO, SC_NONE }, // Gourmet_Popcorn
	{ 11626, HP | SP | AUTO, SC_NONE }, // Kings_Melon_5
	{ 11627, HP | AUTO, SC_NONE }, // High_Q_Beef_Jerky
	{ 11628, SP | AUTO, SC_NONE }, // Fleshy_Larva
	{ 11630, HP | SP, SC_NONE }, // Pignic_Lunch
	{ 11631, HP | SP, SC_NONE }, // 2401_ev_Rainbow
	{ 11632, HP | SP, SC_NONE }, // 2401_ev_Sesamepastry
	{ 11633, HP | AUTO, SC_NONE }, // 2401_ev_WindTteok
	{ 11634, SP | AUTO, SC_NONE }, // 2401_ev_Yugwa
	{ 11636, HP | AUTO, SC_NONE }, // 24_S_Ev_Lime_Soda
	{ 11637, SP | AUTO, SC_NONE }, // 24_S_Ev_Berry_Soda
	{ 11638, HP | AUTO, SC_NONE }, // 24_A_Ev_Choco_C
	{ 11639, SP | AUTO, SC_NONE }, // 24_A_Ev_Egg_C
	{ 11640, HP | AUTO, SC_NONE }, // E_Deli_BBQ
	{ 11641, SP | AUTO, SC_NONE }, // E_Leather_Bottle
	{ 11701, HP | AUTO, SC_NONE }, // Girl_Bunch_Of_Flower
	{ 11703, SP | AUTO, SC_NONE }, // Mysterious_Blood
	{ 11704, HP | AUTO, SC_NONE }, // KETUPAT_F
	{ 11705, HP | AUTO, SC_NONE }, // Special_White_Potion
	{ 11706, HP | AUTO, SC_NONE }, // Steak
	{ 11707, SP | AUTO, SC_NONE }, // Roasted_Beef
	{ 11708, HP | SP | AUTO, SC_NONE }, // Fore_Flank_Sirloin
	{ 11709, HP | SP | AUTO, SC_NONE }, // Fanta_Zero_Lemon
	{ 11710, HP | SP | AUTO, SC_NONE }, // Sakura_Mist
	{ 11711, HP | SP | AUTO, SC_NONE }, // Sakura_Milk_Tea
	{ 11712, HP | SP | AUTO, SC_NONE }, // First_Leaf_Tea
	{ 11713, HP | AUTO, SC_NONE }, // Julia's_Candy
	{ 12016, VEL, SC_SPEEDUP1 }, // Speed_Up_Potion
	{ 12030, BUF, SC_ATKPOTION }, // Box_Of_Grudge
	{ 12031, BUF, SC_MATKPOTION }, // Sleepy_Box
	{ 12041, BUF, SC_STRFOOD }, // Str_Dish01
	{ 12042, BUF, SC_STRFOOD }, // Str_Dish02
	{ 12043, BUF, SC_STRFOOD }, // Str_Dish03
	{ 12044, BUF, SC_STRFOOD }, // Str_Dish04
	{ 12045, BUF, SC_STRFOOD }, // Str_Dish05
	{ 12046, BUF, SC_INTFOOD }, // Int_Dish01
	{ 12047, BUF, SC_INTFOOD }, // Int_Dish02
	{ 12048, BUF, SC_INTFOOD }, // Int_Dish03
	{ 12049, BUF, SC_INTFOOD }, // Int_Dish04
	{ 12050, BUF, SC_INTFOOD }, // Int_Dish05
	{ 12051, BUF, SC_VITFOOD }, // Vit_Dish01
	{ 12052, BUF, SC_VITFOOD }, // Vit_Dish02
	{ 12053, BUF, SC_VITFOOD }, // Vit_Dish03
	{ 12054, BUF, SC_VITFOOD }, // Vit_Dish04
	{ 12055, BUF, SC_VITFOOD }, // Vit_Dish05
	{ 12056, BUF, SC_AGIFOOD }, // Agi_Dish01
	{ 12057, BUF, SC_AGIFOOD }, // Agi_Dish02
	{ 12058, BUF, SC_AGIFOOD }, // Agi_Dish03
	{ 12059, BUF, SC_AGIFOOD }, // Agi_Dish04
	{ 12060, BUF, SC_AGIFOOD }, // Agi_Dish05
	{ 12061, BUF, SC_DEXFOOD }, // Dex_Dish01
	{ 12062, BUF, SC_DEXFOOD }, // Dex_Dish02
	{ 12063, BUF, SC_DEXFOOD }, // Dex_Dish03
	{ 12064, BUF, SC_DEXFOOD }, // Dex_Dish04
	{ 12065, BUF, SC_DEXFOOD }, // Dex_Dish05
	{ 12066, BUF, SC_LUKFOOD }, // Luk_Dish01
	{ 12067, BUF, SC_LUKFOOD }, // Luk_Dish02
	{ 12068, BUF, SC_LUKFOOD }, // Luk_Dish03
	{ 12069, BUF, SC_LUKFOOD }, // Luk_Dish04
	{ 12070, BUF, SC_LUKFOOD }, // Luk_Dish05
	{ 12071, BUF, SC_STRFOOD }, // Str_Dish06
	{ 12072, BUF, SC_STRFOOD }, // Str_Dish07
	{ 12073, BUF, SC_STRFOOD }, // Str_Dish08
	{ 12074, BUF, SC_STRFOOD }, // Str_Dish09
	{ 12075, BUF, SC_STRFOOD }, // Str_Dish10
	{ 12076, BUF, SC_INTFOOD }, // Int_Dish06
	{ 12077, BUF, SC_INTFOOD }, // Int_Dish07
	{ 12078, BUF, SC_INTFOOD }, // Int_Dish08
	{ 12079, BUF, SC_INTFOOD }, // Int_Dish09
	{ 12080, BUF, SC_INTFOOD }, // Int_Dish10
	{ 12081, BUF, SC_VITFOOD }, // Vit_Dish06
	{ 12082, BUF, SC_VITFOOD }, // Vit_Dish07
	{ 12083, BUF, SC_VITFOOD }, // Vit_Dish08
	{ 12084, BUF, SC_VITFOOD }, // Vit_Dish09
	{ 12085, BUF, SC_VITFOOD }, // Vit_Dish10
	{ 12086, BUF, SC_AGIFOOD }, // Agi_Dish06
	{ 12087, BUF, SC_AGIFOOD }, // Agi_Dish07
	{ 12088, BUF, SC_AGIFOOD }, // Agi_Dish08
	{ 12089, BUF, SC_AGIFOOD }, // Agi_Dish09
	{ 12090, BUF, SC_AGIFOOD }, // Agi_Dish10
	{ 12091, BUF, SC_DEXFOOD }, // Dex_Dish06
	{ 12092, BUF, SC_DEXFOOD }, // Dex_Dish07
	{ 12093, BUF, SC_DEXFOOD }, // Dex_Dish08
	{ 12094, BUF, SC_DEXFOOD }, // Dex_Dish09
	{ 12095, BUF, SC_DEXFOOD }, // Dex_Dish10
	{ 12096, BUF, SC_LUKFOOD }, // Luk_Dish06
	{ 12097, BUF, SC_LUKFOOD }, // Luk_Dish07
	{ 12098, BUF, SC_LUKFOOD }, // Luk_Dish08
	{ 12099, BUF, SC_LUKFOOD }, // Luk_Dish09
	{ 12100, BUF, SC_LUKFOOD }, // Luk_Dish10
	{ 12101, BUF, SC_FLEEFOOD }, // Citron
	{ 12102, BUF, SC_HITFOOD }, // Meat_Skewer
	{ 12118, BUF, SC_ARMOR_ELEMENT_FIRE }, // Resist_Fire
	{ 12119, BUF, SC_ARMOR_ELEMENT_WATER }, // Resist_Water
	{ 12120, BUF, SC_ARMOR_ELEMENT_EARTH }, // Resist_Earth
	{ 12121, BUF, SC_ARMOR_ELEMENT_WIND }, // Resist_Wind
	{ 12122, BUF, SC_HITFOOD }, // Sesame_Pastry
	{ 12123, BUF, SC_FLEEFOOD }, // Honey_Pastry
	{ 12124, BUF, SC_BATKFOOD }, // Rainbow_Cake
	{ 12142, BUF, SC_AGIFOOD }, // Magic_Book
	{ 12188, HP | SP, SC_NONE }, // Magical_Moon_Cake
	{ 12191, VEL, SC_ASPDPOTION0 }, // Special_Moon_Cake
	{ 12192, HP | SP, SC_NONE }, // Pumpkin_Pie
	{ 12195, SP, SC_NONE }, // Plain_Rice_Cake
	{ 12196, HP, SC_NONE }, // Hearty_Rice_Cake
	{ 12197, HP | SP, SC_NONE }, // Salty_Rice_Cake
	{ 12202, BUF, SC_FOOD_STR_CASH }, // Str_Dish10_
	{ 12203, BUF, SC_FOOD_AGI_CASH }, // Agi_Dish10_
	{ 12204, BUF, SC_FOOD_INT_CASH }, // Int_Dish10_
	{ 12205, BUF, SC_FOOD_DEX_CASH }, // Dex_Dish10_
	{ 12206, BUF, SC_FOOD_LUK_CASH }, // Luk_Dish10_
	{ 12207, BUF, SC_FOOD_VIT_CASH }, // Vit_Dish10_
	{ 12208, EXP, SC_EXPBOOST }, // Battle_Manual
	{ 12210, EXP, SC_ITEMBOOST }, // Bubble_Gum
	{ 12226, BUF, SC_STRFOOD }, // Examination1
	{ 12227, BUF, SC_INTFOOD }, // Examination2
	{ 12228, BUF, SC_AGIFOOD }, // Examination3
	{ 12229, BUF, SC_STRFOOD }, // Examination4
	{ 12230, BUF, SC_INTFOOD }, // Examination5
	{ 12231, BUF, SC_STRFOOD }, // Examination6
	{ 12232, VEL, SC_ASPDPOTION1 }, // Gingerbread
	{ 12233, HP | SP, SC_NONE }, // Kvass
	{ 12234, HP, SC_NONE }, // Cacao99
	{ 12245, HP, SC_NONE }, // Green_Ale_US
	{ 12250, BUF, SC_STRFOOD }, // Str_Dish10_M
	{ 12251, BUF, SC_AGIFOOD }, // Agi_Dish10_M
	{ 12252, BUF, SC_INTFOOD }, // Int_Dish10_M
	{ 12253, BUF, SC_DEXFOOD }, // Dex_Dish10_M
	{ 12254, BUF, SC_LUKFOOD }, // Luk_Dish10_M
	{ 12255, BUF, SC_VITFOOD }, // Vit_Dish10_M
	{ 12257, HP | SP, SC_NONE }, // Cold_Medicine
	{ 12263, EXP, SC_EXPBOOST }, // Comp_Battle_Manual
	{ 12264, EXP, SC_ITEMBOOST }, // Comp_Bubble_Gum
	{ 12266, BUF, SC_HITFOOD }, // Sesame_Pastry_
	{ 12267, BUF, SC_FLEEFOOD }, // Honey_Pastry_
	{ 12268, BUF, SC_ATKPOTION }, // Rainbow_Cake_
	{ 12269, BUF, SC_ATKPOTION }, // Tasty_Colonel
	{ 12270, BUF, SC_MATKPOTION }, // Tasty_Major
	{ 12271, HP, SC_NONE }, // Mre_A
	{ 12272, BUF, SC_HITFOOD }, // Mre_B
	{ 12273, BUF, SC_FLEEFOOD }, // Mre_C
	{ 12274, BUF, SC_INCREASE_MAXHP }, // Gold_Pill_1
	{ 12275, BUF, SC_INCREASE_MAXSP }, // Gold_Pill_2
	{ 12282, BUF, SC_ATKPOTION }, // Internet_Cafe1
	{ 12283, BUF, SC_ATKPOTION }, // Internet_Cafe2
	{ 12284, BUF, SC_MATKPOTION }, // Internet_Cafe3
	{ 12285, BUF, SC_ATKPOTION }, // Internet_Cafe4
	{ 12292, HP, SC_NONE }, // Unripe_Fruit
	{ 12293, SP, SC_NONE }, // Dried_Yggdrasilberry
	{ 12298, BUF, SC_SPCOST_RATE }, // SP_Potion
	{ 12310, BUF, SC_FLEEFOOD }, // Spray_Of_Flowers
	{ 12312, EXP, SC_EXPBOOST }, // Thick_Manual50
	{ 12319, BUF, SC_ATKPOTION }, // Strawberry_Cake
	{ 12320, BUF, SC_HITFOOD }, // Pineapple_Juice
	{ 12321, BUF, SC_INCCRI }, // Spicy_Sandwich
	{ 12322, HP | SP, SC_NONE }, // Chocolate_Pie
	{ 12331, HP, SC_NONE }, // Ginseng
	{ 12332, SP, SC_NONE }, // Fruit_Juice
	{ 12335, HP | SP, SC_NONE }, // Yummy_Skewered_Dish
	{ 12336, HP | SP, SC_NONE }, // Baked_Mushroom
	{ 12337, HP | SP, SC_NONE }, // Grilled_Sausage
	{ 12375, BUF, SC_ACARAJE }, // Acaraje
	{ 12404, BUF, SC_VITALIZE_POTION }, // Acti_Potion
	{ 12411, EXP, SC_EXPBOOST }, // HE_Battle_Manual
	{ 12412, EXP, SC_ITEMBOOST }, // HE_Bubble_Gum
	{ 12414, VEL, SC_ASPDPOTION0 }, // Guarana_Candy
	{ 12417, BUF, SC_BOOST500 }, // Boost500
	{ 12418, BUF, SC_FULL_SWING_K }, // Full_SwingK
	{ 12419, BUF, SC_MANA_PLUS }, // Mana_Plus
	{ 12420, BUF, SC_MUSTLE_M }, // Stamina_Up_M
	{ 12421, BUF, SC_LIFE_FORCE_F }, // Digestive_F
	{ 12422, BUF, SC_PROMOTE_HEALTH_RESERCH }, // HP_Increase_PotionS
	{ 12423, BUF, SC_PROMOTE_HEALTH_RESERCH }, // HP_Increase_PotionM
	{ 12424, BUF, SC_PROMOTE_HEALTH_RESERCH }, // HP_Increase_PotionL
	{ 12425, BUF, SC_ENERGY_DRINK_RESERCH }, // SP_Increase_PotionS
	{ 12426, BUF, SC_ENERGY_DRINK_RESERCH }, // SP_Increase_PotionM
	{ 12427, BUF, SC_ENERGY_DRINK_RESERCH }, // SP_Increase_PotionL
	{ 12429, BUF, SC_SAVAGE_STEAK }, // Savage_BBQ
	{ 12430, BUF, SC_COCKTAIL_WARG_BLOOD }, // Wug_Blood_Cocktail
	{ 12431, BUF, SC_MINOR_BBQ }, // Minor_Brisket
	{ 12432, BUF, SC_SIROMA_ICE_TEA }, // Siroma_Icetea
	{ 12433, BUF, SC_DROCERA_HERB_STEAMED }, // Drocera_Herb_Stew
	{ 12434, BUF, SC_PUTTI_TAILS_NOODLES }, // Petti_Tail_Noodle
	{ 12436, BUF, SC_VITATA_500 }, // Vitata500
	{ 12437, BUF, SC_EXTRACT_SALAMINE_JUICE }, // Enrich_Celermine_Juice
	{ 12439, EXP, SC_EXPBOOST }, // F_Battle_Manual
	{ 12441, EXP, SC_ITEMBOOST }, // F_Bubble_Gum
	{ 12445, BUF, SC_STRFOOD }, // F_Str_Dish10_
	{ 12446, BUF, SC_AGIFOOD }, // F_Agi_Dish10_
	{ 12447, BUF, SC_INTFOOD }, // F_Int_Dish10_
	{ 12448, BUF, SC_DEXFOOD }, // F_Dex_Dish10_
	{ 12449, BUF, SC_LUKFOOD }, // F_Luk_Dish10_
	{ 12450, BUF, SC_VITFOOD }, // F_Vit_Dish10_
	{ 12458, BUF, SC_INCCRI }, // F_Abrasive
	{ 12459, BUF, SC_L_LIFEPOTION }, // F_Med_Life_Potion
	{ 12460, BUF, SC_S_LIFEPOTION }, // F_Small_Life_Potion
	{ 12461, BUF, SC_INCHEALRATE }, // F_Regeneration_Potion
	{ 12462, BUF, SC_MDEF_RATE }, // F_B_Mdef_Potion
	{ 12463, BUF, SC_MDEF_RATE }, // F_S_Mdef_Potion
	{ 12464, BUF, SC_DEF_RATE }, // F_B_Def_Potion
	{ 12465, BUF, SC_DEF_RATE }, // F_S_Def_Potion
	{ 12495, EXP, SC_EXPBOOST }, // E_Battle_Manual
	{ 12497, EXP, SC_ITEMBOOST }, // E_Bubble_Gum
	{ 12501, BUF, SC_STRFOOD }, // E_Str_Dish10_
	{ 12502, BUF, SC_AGIFOOD }, // E_Agi_Dish10_
	{ 12503, BUF, SC_INTFOOD }, // E_Int_Dish10_
	{ 12504, BUF, SC_DEXFOOD }, // E_Dex_Dish10_
	{ 12505, BUF, SC_LUKFOOD }, // E_Luk_Dish10_
	{ 12506, BUF, SC_VITFOOD }, // E_Vit_Dish10_
	{ 12514, BUF, SC_INCCRI }, // E_Abrasive
	{ 12515, BUF, SC_L_LIFEPOTION }, // E_Med_Life_Potion
	{ 12516, BUF, SC_S_LIFEPOTION }, // E_Small_Life_Potion
	{ 12517, BUF, SC_INCHEALRATE }, // E_Regeneration_Potion
	{ 12562, EXP, SC_ITEMBOOST }, // Bubble_Gum_Plus
	{ 12578, BUF, SC_G_LIFEPOTION }, // Rapid_Life_Water
	{ 12601, HP | SP, SC_NONE }, // Cold_Watermelon_Juice
	{ 12624, HP | SP, SC_NONE }, // Delicious_Jelly
	{ 12646, BUF, SC_LUKFOOD }, // Takoyaki
	{ 12666, BUF, SC_SKF_MATK }, // Thai_Perfume_MATK
	{ 12667, BUF, SC_SKF_ATK }, // Thai_Perfume_ATK
	{ 12668, BUF, SC_SKF_ASPD }, // Thai_Perfume_ASPD
	{ 12669, BUF, SC_SKF_CAST }, // Thai_Perfume_CAST
	{ 12684, VEL, SC_ATTHASTE_CASH }, // ASPD_Potion
	{ 12704, HP, SC_NONE }, // Elixir_Of_Life
	{ 12705, EXP, SC_EXPBOOST }, // Noble_Nameplate
	{ 12709, HP | SP, SC_NONE }, // Guyak_Candy
	{ 12710, VEL, SC_SPEEDUP1 }, // Guyak_Pudding
	{ 12711, HP | AUTO, SC_NONE }, // Pretzel
	{ 12766, EXP, SC_JEXPBOOST }, // Reward_Job_BM25
	{ 12791, BUF, SC_COMBAT_PILL }, // Combat_Pill
	{ 12805, BUF, SC_MYSTICPOWDER }, // Mystic_Powder
	{ 12832, BUF, SC_M_LIFEPOTION }, // Mysterious_Water
	{ 12872, EXP, SC_EXPBOOST }, // Battle_Manual_Limit
	{ 12883, BUF, SC_ALMIGHTY }, // Almighty
	{ 12884, VEL, SC_ASPDPOTION0 }, // Infinite_Center_Potion
	{ 12885, VEL, SC_ASPDPOTION1 }, // Ifn_Awakening_Potion
	{ 12886, VEL, SC_ASPDPOTION2 }, // Infinite_Berserk_Potion
	{ 14509, VEL, SC_ASPDPOTION0 }, // Light_Center_Pot
	{ 14510, VEL, SC_ASPDPOTION1 }, // Light_Awakening_Pot
	{ 14511, VEL, SC_ASPDPOTION2 }, // Light_Berserk_Pot
	{ 14522, HP, SC_NONE }, // Big_Bun
	{ 14523, SP, SC_NONE }, // Pill_
	{ 14524, HP | SP, SC_NONE }, // Superb_Fish_Slice
	{ 14525, BUF, SC_ATKPOTION }, // Chewy_Ricecake
	{ 14526, BUF, SC_MATKPOTION }, // Oriental_Pastry
	{ 14530, BUF, SC_FLEEFOOD }, // Flee_30_Scroll
	{ 14531, BUF, SC_HITFOOD }, // Accuracy_30_Scroll
	{ 14532, EXP, SC_EXPBOOST }, // Battle_Manual25
	{ 14533, EXP, SC_EXPBOOST }, // Battle_Manual100
	{ 14534, BUF, SC_S_LIFEPOTION }, // Small_Life_Potion
	{ 14535, BUF, SC_L_LIFEPOTION }, // Med_Life_Potion
	{ 14536, BUF, SC_INCCRI }, // Abrasive
	{ 14537, BUF, SC_INCHEALRATE }, // Regeneration_Potion
	{ 14541, BUF, SC_DEF_RATE }, // S_Def_Potion
	{ 14542, BUF, SC_DEF_RATE }, // B_Def_Potion
	{ 14543, BUF, SC_MDEF_RATE }, // S_Mdef_Potion
	{ 14544, BUF, SC_MDEF_RATE }, // B_Mdef_Potion
	{ 14545, EXP, SC_EXPBOOST }, // Battle_Manual_X3
	{ 14551, BUF, SC_STRFOOD }, // Str_Dish01_
	{ 14552, BUF, SC_STRFOOD }, // Str_Dish02_
	{ 14553, BUF, SC_STRFOOD }, // Str_Dish03_
	{ 14554, BUF, SC_INTFOOD }, // Int_Dish01_
	{ 14555, BUF, SC_INTFOOD }, // Int_Dish02_
	{ 14556, BUF, SC_INTFOOD }, // Int_Dish03_
	{ 14557, BUF, SC_VITFOOD }, // Vit_Dish01_
	{ 14558, BUF, SC_VITFOOD }, // Vit_Dish02_
	{ 14559, BUF, SC_VITFOOD }, // Vit_Dish03_
	{ 14560, BUF, SC_AGIFOOD }, // Agi_Dish01_
	{ 14561, BUF, SC_AGIFOOD }, // Agi_Dish02_
	{ 14562, BUF, SC_AGIFOOD }, // Agi_Dish03_
	{ 14563, BUF, SC_DEXFOOD }, // Dex_Dish01_
	{ 14564, BUF, SC_DEXFOOD }, // Dex_Dish02_
	{ 14565, BUF, SC_DEXFOOD }, // Dex_Dish03_
	{ 14566, BUF, SC_LUKFOOD }, // Luk_Dish01_
	{ 14567, BUF, SC_LUKFOOD }, // Luk_Dish02_
	{ 14568, BUF, SC_LUKFOOD }, // Luk_Dish03_
	{ 14575, BUF, SC_STRFOOD }, // Str_Dish05_
	{ 14576, BUF, SC_INTFOOD }, // Int_Dish05_
	{ 14577, BUF, SC_VITFOOD }, // Vit_Dish05_
	{ 14578, BUF, SC_AGIFOOD }, // Agi_Dish05_
	{ 14579, BUF, SC_DEXFOOD }, // Dex_Dish05_
	{ 14580, BUF, SC_LUKFOOD }, // Luk_Dish05_
	{ 14592, EXP, SC_JEXPBOOST }, // Job_Manual50
	{ 14600, BUF, SC_MENTAL_POTION }, // Mental_Potion
	{ 14601, BUF, SC_FLEEFOOD }, // Tyr's_Blessing
	{ 14606, EXP, SC_JEXPBOOST }, // Job_Manual25
	{ 14611, BUF, SC_DEF_RATE }, // M_Def_Potion
	{ 14612, BUF, SC_MDEF_RATE }, // M_Mdef_Potion
	{ 14614, BUF, SC_DEF_RATE }, // Ex_Def_Potion
	{ 14616, BUF, SC_FOOD_STR_CASH }, // STR_Biscuit_Stick
	{ 14618, BUF, SC_FOOD_AGI_CASH }, // AGI_Biscuit_Stick
	{ 14619, BUF, SC_FOOD_INT_CASH }, // INT_Biscuit_Stick
	{ 14620, BUF, SC_FOOD_DEX_CASH }, // DEX_Biscuit_Stick
	{ 14621, BUF, SC_FOOD_LUK_CASH }, // LUK_Biscuit_Stick
	{ 14646, BUF, SC_ALMIGHTY }, // Orleans_Full_Course
	{ 14765, EXP, SC_JEXPBOOST }, // Job_Manual_Limit
	{ 14766, BUF, SC_LIMIT_POWER_BOOSTER }, // Limit_Power_Booster
	{ 14841, HP, SC_NONE }, // DF_Songpyun
	{ 14847, BUF, SC_S_LIFEPOTION }, // DF_Small_Life_Potion
	{ 14849, BUF, SC_VITFOOD }, // DF_Vit_Dish10
	{ 14850, BUF, SC_LUKFOOD }, // DF_Luk_Dish10
	{ 14851, BUF, SC_DEXFOOD }, // DF_Dex_Dish10
	{ 14852, BUF, SC_INTFOOD }, // DF_Int_Dish10
	{ 14853, BUF, SC_AGIFOOD }, // DF_Agi_Dish10
	{ 14854, BUF, SC_STRFOOD }, // DF_Str_Dish10
	{ 14862, BUF, SC_FLEEFOOD }, // DF_Tyr's_Blessing
	{ 14875, BUF, SC_L_LIFEPOTION }, // DF_Med_Life_Potion
	{ 14886, BUF, SC_ULTIMATECOOK }, // UltimateCook_S
	{ 14887, BUF, SC_ULTIMATECOOK }, // EF_UltimateCook
	{ 14908, HP, SC_NONE }, // Korea_Rice_Cake_B
	{ 22542, VEL, SC_ASPDPOTION0 }, // Center_Potion_B
	{ 22543, VEL, SC_ASPDPOTION2 }, // Berserk_Potion_B
	{ 22544, VEL, SC_ASPDPOTION1 }, // Awakening_Potion_B
	{ 22545, VEL, SC_SPEEDUP1 }, // Speed_Up_Potion_B
	{ 22553, BUF, SC_BATKFOOD }, // Rainbow_Cake_B
	{ 22614, EXP, SC_EXPBOOST }, // Premium_Manual
	{ 22624, HP, SC_NONE }, // Riesen_Bretzel
	{ 22657, HP, SC_NONE }, // Honey_Rice_Cake_
	{ 22675, BUF, SC_INTFOOD }, // Mystery_Scroll
	{ 22686, HP | SP, SC_NONE }, // Solo_Cookie
	{ 22773, VEL, SC_ASPDPOTION0 }, // Piranha_Skewered
	{ 22775, BUF, SC_DEF_RATE }, // Eel_Skewered
	{ 22776, BUF, SC_MDEF_RATE }, // Carp_Skewered
	{ 22816, BUF, SC_M_LIFEPOTION }, // G_Mysterious_Water
	{ 22817, BUF, SC_S_LIFEPOTION }, // G_Small_Life_Potion
	{ 22818, BUF, SC_L_LIFEPOTION }, // G_Med_Life_Potion
	{ 22819, BUF, SC_ALMIGHTY }, // G_Almighty
	{ 22820, VEL, SC_ATTHASTE_CASH }, // G_ASPD_Potion
	{ 22979, EXP, SC_EXPBOOST }, // Comp_Battle_Bubble
	{ 23012, BUF, SC_S_MANAPOTION }, // Comp_Small_Mana_Potion
	{ 23042, HP | SP, SC_NONE }, // Seed_Of_Yggdrasil_
	{ 23046, BUF, SC_MYSTICPOWDER }, // Comp_Mystic_Powder
	{ 23047, BUF, SC_FLEEFOOD }, // Comp_Tyr's_Blessing
	{ 23048, BUF, SC_INCHEALRATE }, // Comp_Regenerate_Potion
	{ 23203, BUF, SC_S_MANAPOTION }, // Small_Mana_Potion
	{ 23221, BUF, SC_FOOD_DEX_CASH }, // EF_DEX_Biscuit_Stick
	{ 23222, BUF, SC_FOOD_LUK_CASH }, // EF_LUK_Biscuit_Stick
	{ 23223, BUF, SC_FOOD_STR_CASH }, // EF_STR_Biscuit_Stick
	{ 23225, BUF, SC_FOOD_AGI_CASH }, // EF_AGI_Biscuit_Stick
	{ 23226, BUF, SC_FOOD_INT_CASH }, // EF_INT_Biscuit_Stick
	{ 23320, BUF, SC_HITFOOD }, // Melon_Juice
	{ 23475, BUF, SC_INFINITY_DRINK }, // Infinity_Drink
	{ 23549, BUF, SC_HITFOOD }, // Snow_Cookie
	{ 23550, BUF, SC_ATKPOTION }, // Winter_Cookie
	{ 23551, VEL, SC_ASPDPOTION0 }, // Festi_Cookie
	{ 23552, BUF, SC_MATKPOTION }, // Flora_Cookie
	{ 23604, BUF, SC_ALMIGHTY }, // Main_Dish_Course
	{ 23605, BUF, SC_LIMIT_POWER_BOOSTER }, // Challenge_Drink
	{ 23607, BUF, SC_INFINITY_DRINK }, // Unlimited_Drink
	{ 23611, BUF, SC_INCREASE_MAXSP }, // Mimir_Spring_Water
	{ 23612, BUF, SC_FLEEFOOD }, // Baldrs_Blessing
	{ 23660, HP | SP, SC_NONE }, // Dogly_Bottle_Z
	{ 23725, BUF, SC_ALMIGHTY }, // E_Main_Dish_C
	{ 23726, BUF, SC_LIMIT_POWER_BOOSTER }, // E_Challenge_Drink
	{ 23727, BUF, SC_INFINITY_DRINK }, // E_Unlimited_Drink
	{ 23732, BUF, SC_INCREASE_MAXSP }, // E_Mimir_Spring_W
	{ 23733, BUF, SC_FLEEFOOD }, // E_Baldrs_Blessing
	{ 23898, BUF, SC_LIMIT_POWER_BOOSTER }, // Comp_Power_Booster
	{ 23899, BUF, SC_ALMIGHTY }, // Comp_Almighty
	{ 59825, HP | AUTO, SC_NONE }, // Alq_Herbal_Draught
	{ 59826, SP | AUTO, SC_NONE }, // Alq_Azure_Draught
	{ 59832, HP | AUTO, SC_NONE }, // Alq_Greater_Herbal
	{ 59833, SP | AUTO, SC_NONE }, // Alq_Greater_Azure
	{ 59838, HP | SP, SC_NONE }, // Alq_Twin_Elixir
	{ 59842, HP | SP, SC_NONE }, // Alq_Philosopher_Elixir
	{ 100005, BUF, SC_S_MANAPOTION }, // G_Small_Mana_Potion
	{ 100007, BUF, SC_LIMIT_POWER_BOOSTER }, // G_Limit_Power_Booster
	{ 100008, BUF, SC_INFINITY_DRINK }, // G_Infinity_Drink
	{ 100075, BUF, SC_STRFOOD }, // DishSet05
	{ 100076, BUF, SC_STRFOOD }, // DishSet06
	{ 100077, BUF, SC_STRFOOD }, // DishSet07
	{ 100078, BUF, SC_STRFOOD }, // DishSet08
	{ 100079, BUF, SC_STRFOOD }, // DishSet09
	{ 100080, BUF, SC_STRFOOD }, // DishSet10
	{ 100081, EXP, SC_EXPBOOST }, // Kr_B_Special01
	{ 100316, BUF, SC_FLEEFOOD }, // G_Tyrs_Blessing
	{ 100317, BUF, SC_MENTAL_POTION }, // G_Mental_Potion
	{ 100333, BUF, SC_INFINITY_DRINK }, // E_Infinity_Drink
	{ 100351, EXP, SC_EXPBOOST }, // Core_Battle_Manual
	{ 100352, EXP, SC_EXPBOOST }, // Real_Battle_Manual
	{ 100848, HP | SP, SC_NONE }, // Watermelon_Pudding_J
	{ 100906, BUF, SC_S_LIFEPOTION }, // E_All_In_One_Buff
	{ 101097, BUF, SC_INFINITY_DRINK }, // DF_Infinity_Drink
	{ 101126, HP | SP, SC_NONE }, // DF_Halloween_Candy
	{ 101322, HP | SP, SC_NONE }, // TH_DF_Special01
	{ 101336, BUF, SC_FOOD_DEX_CASH }, // DF_DEX_Biscuit_Stick
	{ 101474, EXP, SC_EXPBOOST }, // Booster_B_M_1
	{ 101475, EXP, SC_EXPBOOST }, // Booster_B_M_2
	{ 101513, BUF, SC_FOOD_STR_CASH }, // DF_STR_Biscuit_Stick
	{ 101514, BUF, SC_FOOD_INT_CASH }, // DF_INT_Biscuit_Stick
	{ 101947, EXP, SC_ITEMBOOST }, // A_Bubble_Gum
	{ 102121, BUF, SC_FOOD_AGI_CASH }, // DF_AGI_Biscuit_Stick
	{ 102128, BUF, SC_LIMIT_POWER_BOOSTER }, // All_In_One_buff
	{ 102129, BUF, SC_S_LIFEPOTION }, // All_In_One_Healing
	{ 1100003, HP | AUTO, SC_NONE }, // Concentrated_R_P
	{ 1100004, SP | AUTO, SC_NONE }, // Concentrated_B_P
	{ 1100005, HP | AUTO, SC_NONE }, // Concentrated_G_P
	{ 1100006, HP | AUTO, SC_NONE }, // Ep19_Dry_Icegangu
	{ 1100010, SP | AUTO, SC_NONE }, // Poring_Kombucha
	{ 1100011, HP | AUTO, SC_NONE }, // Monster_Bread
	{ 1100012, SP | AUTO, SC_NONE }, // Monster_Bread_
	{ 1100014, SP | AUTO, SC_NONE }, // Grilled_Fish
	{ 1100015, HP | SP, SC_NONE }, // Grilled_Veg_Skewers_
	{ 1100016, SP | AUTO, SC_NONE }, // Night_M_Ice_Flakes
	{ 1100017, HP | AUTO, SC_NONE }, // Night_M_Ice_Cream
	{ 1100018, SP | AUTO, SC_NONE }, // Night_M_Cotton_Candy
	{ 1100019, HP | AUTO, SC_NONE }, // Grilled_Veg_Skewers
	{ 1100020, SP | AUTO, SC_NONE }, // Grilled_Hm_Sausage
	{ 1100021, SP | AUTO, SC_NONE }, // 2403_ev_Berry_Cup
	{ 1100022, HP | AUTO, SC_NONE }, // 2403_ev_Macaron
	{ 1100028, SP | AUTO, SC_NONE }, // aegis_1100028
	{ 1100029, HP | AUTO, SC_NONE }, // aegis_1100029
	{ 1100032, HP | AUTO, SC_NONE }, // CLB_HM_3Cheese
	{ 1100033, HP | AUTO, SC_NONE }, // CLB_HM_Pizzalio
	{ 1100034, SP | AUTO, SC_NONE }, // CLB_HM_PC_Yangnyeom
	{ 1100035, SP | AUTO, SC_NONE }, // CLB_HM_PC_Hot_Fried
	{ 1100036, HP | AUTO, SC_NONE }, // aegis_1100036
};

// Itens de três efeitos ou mais: o bot só usa com todos livres, para não apagar outro prato (#1252). SC_NONE fecha a lista.
struct Multi { int32 id; sc_type sc[18]; };
inline const Multi MULTI[] = {
	{ 12226, { SC_STRFOOD, SC_DEXFOOD, SC_ATKPOTION, SC_MATKFOOD, SC_NONE } }, // Examination1
	{ 12227, { SC_INTFOOD, SC_VITFOOD, SC_LUKFOOD, SC_ATKPOTION, SC_NONE } }, // Examination2
	{ 12228, { SC_AGIFOOD, SC_ATKPOTION, SC_MATKFOOD, SC_NONE } }, // Examination3
	{ 12229, { SC_STRFOOD, SC_AGIFOOD, SC_VITFOOD, SC_MATKFOOD, SC_NONE } }, // Examination4
	{ 12230, { SC_INTFOOD, SC_DEXFOOD, SC_ATKPOTION, SC_MATKFOOD, SC_NONE } }, // Examination5
	{ 12231, { SC_STRFOOD, SC_DEXFOOD, SC_AGIFOOD, SC_INTFOOD, SC_VITFOOD, SC_LUKFOOD, SC_ATKPOTION, SC_MATKFOOD, SC_NONE } }, // Examination6
	{ 12646, { SC_LUKFOOD, SC_ATKPOTION, SC_MATKPOTION, SC_NONE } }, // Takoyaki
	{ 12883, { SC_ALMIGHTY, SC_STRFOOD, SC_AGIFOOD, SC_INTFOOD, SC_DEXFOOD, SC_LUKFOOD, SC_VITFOOD, SC_NONE } }, // Almighty
	{ 14601, { SC_FLEEFOOD, SC_HITFOOD, SC_ATKPOTION, SC_MATKPOTION, SC_NONE } }, // Tyr's_Blessing
	{ 14862, { SC_FLEEFOOD, SC_HITFOOD, SC_ATKPOTION, SC_MATKPOTION, SC_NONE } }, // DF_Tyr's_Blessing
	{ 14886, { SC_STRFOOD, SC_AGIFOOD, SC_VITFOOD, SC_INTFOOD, SC_DEXFOOD, SC_LUKFOOD, SC_ALMIGHTY, SC_NONE } }, // UltimateCook_S
	{ 14887, { SC_STRFOOD, SC_AGIFOOD, SC_VITFOOD, SC_INTFOOD, SC_DEXFOOD, SC_LUKFOOD, SC_ALMIGHTY, SC_NONE } }, // EF_UltimateCook
	{ 22819, { SC_ALMIGHTY, SC_STRFOOD, SC_AGIFOOD, SC_INTFOOD, SC_DEXFOOD, SC_LUKFOOD, SC_VITFOOD, SC_NONE } }, // G_Almighty
	{ 23047, { SC_FLEEFOOD, SC_HITFOOD, SC_ATKPOTION, SC_MATKPOTION, SC_NONE } }, // Comp_Tyr's_Blessing
	{ 23612, { SC_FLEEFOOD, SC_HITFOOD, SC_ATKPOTION, SC_MATKPOTION, SC_NONE } }, // Baldrs_Blessing
	{ 23733, { SC_FLEEFOOD, SC_HITFOOD, SC_ATKPOTION, SC_MATKPOTION, SC_NONE } }, // E_Baldrs_Blessing
	{ 23899, { SC_ALMIGHTY, SC_STRFOOD, SC_AGIFOOD, SC_INTFOOD, SC_DEXFOOD, SC_LUKFOOD, SC_VITFOOD, SC_NONE } }, // Comp_Almighty
	{ 100075, { SC_STRFOOD, SC_AGIFOOD, SC_VITFOOD, SC_INTFOOD, SC_DEXFOOD, SC_LUKFOOD, SC_NONE } }, // DishSet05
	{ 100076, { SC_STRFOOD, SC_AGIFOOD, SC_VITFOOD, SC_INTFOOD, SC_DEXFOOD, SC_LUKFOOD, SC_NONE } }, // DishSet06
	{ 100077, { SC_STRFOOD, SC_AGIFOOD, SC_VITFOOD, SC_INTFOOD, SC_DEXFOOD, SC_LUKFOOD, SC_NONE } }, // DishSet07
	{ 100078, { SC_STRFOOD, SC_AGIFOOD, SC_VITFOOD, SC_INTFOOD, SC_DEXFOOD, SC_LUKFOOD, SC_NONE } }, // DishSet08
	{ 100079, { SC_STRFOOD, SC_AGIFOOD, SC_VITFOOD, SC_INTFOOD, SC_DEXFOOD, SC_LUKFOOD, SC_NONE } }, // DishSet09
	{ 100080, { SC_STRFOOD, SC_AGIFOOD, SC_VITFOOD, SC_INTFOOD, SC_DEXFOOD, SC_LUKFOOD, SC_NONE } }, // DishSet10
	{ 100316, { SC_FLEEFOOD, SC_HITFOOD, SC_ATKPOTION, SC_MATKPOTION, SC_NONE } }, // G_Tyrs_Blessing
	{ 100906, { SC_S_LIFEPOTION, SC_L_LIFEPOTION, SC_M_LIFEPOTION, SC_S_MANAPOTION, SC_ALMIGHTY, SC_INFINITY_DRINK, SC_STRFOOD, SC_AGIFOOD, SC_VITFOOD, SC_INTFOOD, SC_DEXFOOD, SC_LUKFOOD, SC_FLEEFOOD, SC_HITFOOD, SC_ATKPOTION, SC_MATKPOTION, SC_LIMIT_POWER_BOOSTER, SC_NONE } }, // E_All_In_One_Buff
	{ 102129, { SC_S_LIFEPOTION, SC_L_LIFEPOTION, SC_M_LIFEPOTION, SC_NONE } }, // All_In_One_Healing
};

} // namespace autocaca_itens
