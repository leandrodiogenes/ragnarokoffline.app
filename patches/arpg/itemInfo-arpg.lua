-- ARPG Equipments Mod - Made by Iguera
--
-- The 6 tiered chests and their sprites (Chests T1-T3 are meant for Pre-Renewal and levels 1-100 // Chests T4-T6 are meant for Renewal and levels 101-250)
-- Make sure you are not using these Item IDs with any other mod
-- Commom Chest (Tier 1)
-- Uncommom Chest (Tier 2)
-- Magic Chest (Tier 3)
-- Rare Chest (Tier 4)
-- Unique Chest (Tier 5)
-- Legendary Chest (Tier 6)

tbl2 = {
	[55000] = {
		unidentifiedDisplayName = "Common Equipment Chest T1",
		unidentifiedResourceName = "빨간상자",
		unidentifiedDescriptionName = { "I wonder what's inside it..." },
		identifiedDisplayName = "Common Equipment Chest T1",
		identifiedResourceName = "빨간상자",
		identifiedDescriptionName = {
			"^0000FF(ARPG Equipment Mod)^000000",
			"A mysterious chest with broken seals, maybe there's something I can use inside it...",
			"------------------------",
			"Weight : ^7777771^000000"
		},
		slotCount = 0,
		ClassNum = 0
	},
	
	[55001] = {
		unidentifiedDisplayName = "Uncommon Equipment Chest T2",
		unidentifiedResourceName = "오래된노란상자",
		unidentifiedDescriptionName = { "I wonder what's inside it..." },
		identifiedDisplayName = "Uncommon Equipment Chest T2",
		identifiedResourceName = "오래된노란상자",
		identifiedDescriptionName = {
			"^0000FF(ARPG Equipment Mod)^000000",
			"A mysterious glowing chest, maybe there's something rare inside it...",
			"------------------------",
			"Weight : ^7777771^000000"
		},
		slotCount = 0,
		ClassNum = 0
	},
	
	[55002] = {
		unidentifiedDisplayName = "Magic Equipment Chest T3",
		unidentifiedResourceName = "졸린상자",
		unidentifiedDescriptionName = { "I wonder what's inside it..." },
		identifiedDisplayName = "Magic Equipment Chest T3",
		identifiedResourceName = "졸린상자",
		identifiedDescriptionName = {
			"^0000FF(ARPG Equipment Mod)^000000",
			"A glowing chest with ornaments, there's probably something special inside it...",
			"------------------------",
			"Weight : ^7777771^000000"
		},
		slotCount = 0,
		ClassNum = 0
	},

	[55003] = {
		unidentifiedDisplayName = "Rare Equipment Chest T4",
		unidentifiedResourceName = "보물상자_",
		unidentifiedDescriptionName = { "I wonder what's inside it..." },
		identifiedDisplayName = "Rare Equipment Chest T4",
		identifiedResourceName = "보물상자_",
		identifiedDescriptionName = {
			"^0000FF(ARPG Equipment Mod)^000000",
			"A golden glowing chest with ornaments, I'm sure whatever is inside it will help in my journey...",
			"------------------------",
			"Weight : ^7777771^000000"
		},
		slotCount = 0,
		ClassNum = 0
	},

	[55004] = {
		unidentifiedDisplayName = "Unique Equipment Chest T5",
		unidentifiedResourceName = "햇빛의상자",
		unidentifiedDescriptionName = { "I wonder what's inside it..." },
		identifiedDisplayName = "Unique Equipment Chest T5",
		identifiedResourceName = "햇빛의상자",
		identifiedDescriptionName = {
			"^0000FF(ARPG Equipment Mod)^000000",
			"This chest is shining so bright I can barely keep my eyes opened, maybe there's something VERY special inside it...",
			"------------------------",
			"Weight : ^7777771^000000"
		},
		slotCount = 0,
		ClassNum = 0
	},

	[55005] = {
		unidentifiedDisplayName = "Legendary Equipment Chest T6",
		unidentifiedResourceName = "라피네뚝딱상자",
		unidentifiedDescriptionName = { "I wonder what's inside it..." },
		identifiedDisplayName = "Legendary Equipment Chest T6",
		identifiedResourceName = "라피네뚝딱상자",
		identifiedDescriptionName = {
			"^0000FF(ARPG Equipment Mod)^000000",
			"A  platinum chest surrounded by forbidden seals, whatever is inside it must be filled with powerful ancient enchantments...",
			"------------------------",
			"Weight : ^7777771^000000"
		},
		slotCount = 0,
		ClassNum = 0
	}
}
-- ARPG Equipments Mod - Made by Iguera
--
-- Item that enables item destruction to get Essence in return, which is used for advanced item crafting

tbl = {
	[56000] = {
		unidentifiedDisplayName = "ARPG Mod - Equipment Essence",
		unidentifiedResourceName = "반짝이는돌", -- Uses Emerald gem sprite
		unidentifiedDescriptionName = { "A crystalized essence extracted from equipment. You can use it for advanced crafting" },
		identifiedDisplayName = "ARPG Mod - Equipment Essence",
		identifiedResourceName = "반짝이는돌",
		identifiedDescriptionName = {
			"^0000FF(ARPG Equipment Mod Material)^000000",
			"A crystalized essence extracted from equipment. You can use it for advanced crafting",
			"------------------------",
			"Weight : ^7777770^000000"
		},
		slotCount = 0,
		ClassNum = 0
	},

	[56001] = {
		unidentifiedDisplayName = "ARPG Mod - Attributes Scroll 1",
		unidentifiedResourceName = "주문서다발", -- Uses Emerald gem sprite
		unidentifiedDescriptionName = { "A scroll containing extracted bonus stats. A expert Blacksmith can transfuse its properties into another Equipment" },
		identifiedDisplayName = "ARPG Mod - Attributes Scroll 1",
		identifiedResourceName = "주문서다발",
		identifiedDescriptionName = {
			"^0000FF(ARPG Equipment Mod Material)^000000",
			"A scroll containing ^0000FFextracted bonus stats^000000. An expert Blacksmith can transfuse its properties into another Equipment",
			"^00FF00You can only hold up to 5 of these at any given time!^000000",
			"------------------------",
			"Weight : ^7777770^000000"
		},
		slotCount = 0,
		ClassNum = 0
	},

	[56002] = {
		unidentifiedDisplayName = "ARPG Mod - Attributes Scroll 2",
		unidentifiedResourceName = "주문서다발", -- Uses Emerald gem sprite
		unidentifiedDescriptionName = { "A scroll containing extracted bonus stats. A expert Blacksmith can transfuse its properties into another Equipment" },
		identifiedDisplayName = "ARPG Mod - Attributes Scroll 2",
		identifiedResourceName = "주문서다발",
		identifiedDescriptionName = {
			"^0000FF(ARPG Equipment Mod Material)^000000",
			"A scroll containing ^0000FFextracted bonus stats^000000. An expert Blacksmith can transfuse its properties into another Equipment",
			"^00FF00You can only hold up to 5 of these at any given time!^000000",
			"------------------------",
			"Weight : ^7777770^000000"
		},
		slotCount = 0,
		ClassNum = 0
	},

	[56003] = {
		unidentifiedDisplayName = "ARPG Mod - Attributes Scroll 3",
		unidentifiedResourceName = "주문서다발", -- Uses Emerald gem sprite
		unidentifiedDescriptionName = { "A scroll containing extracted bonus stats. A expert Blacksmith can transfuse its properties into another Equipment" },
		identifiedDisplayName = "ARPG Mod - Attributes Scroll 3",
		identifiedResourceName = "주문서다발",
		identifiedDescriptionName = {
			"^0000FF(ARPG Equipment Mod Material)^000000",
			"A scroll containing ^0000FFextracted bonus stats^000000. An expert Blacksmith can transfuse its properties into another Equipment",
			"^00FF00You can only hold up to 5 of these at any given time!^000000",
			"------------------------",
			"Weight : ^7777770^000000"
		},
		slotCount = 0,
		ClassNum = 0
	},

	[56004] = {
		unidentifiedDisplayName = "ARPG Mod - Attributes Scroll 4",
		unidentifiedResourceName = "주문서다발", -- Uses Emerald gem sprite
		unidentifiedDescriptionName = { "A scroll containing extracted bonus stats. A expert Blacksmith can transfuse its properties into another Equipment" },
		identifiedDisplayName = "ARPG Mod - Attributes Scroll 4",
		identifiedResourceName = "주문서다발",
		identifiedDescriptionName = {
			"^0000FF(ARPG Equipment Mod Material)^000000",
			"A scroll containing ^0000FFextracted bonus stats^000000. An expert Blacksmith can transfuse its properties into another Equipment",
			"^00FF00You can only hold up to 5 of these at any given time!^000000",
			"------------------------",
			"Weight : ^7777770^000000"
		},
		slotCount = 0,
		ClassNum = 0
	},

	[56005] = {
		unidentifiedDisplayName = "ARPG Mod - Attributes Scroll 5",
		unidentifiedResourceName = "주문서다발", -- Uses Emerald gem sprite
		unidentifiedDescriptionName = { "A scroll containing extracted bonus stats. A expert Blacksmith can transfuse its properties into another Equipment" },
		identifiedDisplayName = "ARPG Mod - Attributes Scroll 5",
		identifiedResourceName = "주문서다발",
		identifiedDescriptionName = {
			"^0000FF(ARPG Equipment Mod Material)^000000",
			"A scroll containing ^0000FFextracted bonus stats^000000. An expert Blacksmith can transfuse its properties into another Equipment",
			"^00FF00You can only hold up to 5 of these at any given time!^000000",
			"------------------------",
			"Weight : ^7777770^000000"
		},
		slotCount = 0,
		ClassNum = 0
	},
}

-- Juntas no épico 50: as duas tabelas do mod viram uma só.
for k, v in pairs(tbl2) do tbl[k] = v end
tbl2 = nil
