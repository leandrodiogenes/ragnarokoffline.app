-- Missing client text for items in Mercado Central's main stock.
-- Names match the server catalogue. Keep this file in the mod so an asset
-- rebuild does not discard the fix.
tbl = {}

local divider = "_______________________"
local blue = "^0000FF"
local label = "^0000CC"
local reset = "^000000"

local function trim(value)
    return value:match("^%s*(.-)%s*$")
end

local function section(lines, heading, effect)
    if #lines > 0 then
        lines[#lines + 1] = divider
    end
    lines[#lines + 1] = blue .. heading .. reset .. ":"
    lines[#lines + 1] = effect
end

-- "[Grade D]: bonus", a forma que o tooltip acende (#1892); "C and B: +10% each" vira uma linha para cada grau.
local function grades(lines, which, effect)
    local title = "^CC3D3D[Grade Bonus]" .. reset
    local open = false
    for _, line in ipairs(lines) do
        open = open or line == title
    end
    if not open then
        if #lines > 0 then
            lines[#lines + 1] = divider
        end
        lines[#lines + 1] = title
    end
    local each = which:find(" and ", 1, true)
    for grade in which:gmatch("%f[%w][A-D]%f[%W]") do
        lines[#lines + 1] = "[Grade " .. grade .. "]: " .. (each and effect:gsub(" each%.?$", ".") or effect)
    end
end

local function equipmentDetails(lines, value)
    lines[#lines + 1] = divider
    local first = true
    for part in value:gmatch("[^|]+") do
        local field = trim(part)
        if first then
            first = false
            if field == "Upper Headgear" then
                lines[#lines + 1] = label .. "Type:" .. reset .. " Headgear"
                lines[#lines + 1] = label .. "Position:" .. reset .. " Upper"
            else
                lines[#lines + 1] = label .. "Type:" .. reset .. " " .. field
            end
        else
            local defense = field:match("^DEF (%d+)$")
            local attack = field:match("^ATK (%d+)$")
            local weight = field:match("^Weight (%d+)$")
            local armorLevel = field:match("^Armor Lv%. (%d+)$")
            local weaponLevel = field:match("^Weapon Lv%. (%d+)$")
            local requiredLevel = field:match("^Required Lv%. (%d+)$")
            if defense then
                lines[#lines + 1] = label .. "Defense:" .. reset .. " " .. defense
            elseif attack then
                lines[#lines + 1] = label .. "Attack:" .. reset .. " " .. attack
            elseif weight then
                lines[#lines + 1] = label .. "Weight:" .. reset .. " " .. weight
            elseif armorLevel then
                lines[#lines + 1] = label .. "Armor Level:" .. reset .. " " .. armorLevel
            elseif weaponLevel then
                lines[#lines + 1] = label .. "Weapon Level:" .. reset .. " " .. weaponLevel
            elseif requiredLevel then
                lines[#lines + 1] = divider
                lines[#lines + 1] = label .. "Requirement:" .. reset
                lines[#lines + 1] = "Base Level " .. requiredLevel
            else
                lines[#lines + 1] = field
            end
        end
    end
end

local function formatDescription(description)
    local lines = {}
    for _, raw in ipairs(description) do
        local expanded = raw:gsub(" At %+(%d+):", "\nAt +%1:")
        expanded = expanded:gsub("%. C and B:", ".\nGrade C and B:")
        expanded = expanded:gsub("%. C:", ".\nGrade C:")
        expanded = expanded:gsub("%. A:", ".\nGrade A:")
        for line in expanded:gmatch("[^\n]+") do
            local count, effect = line:match("^Each (%d+) refine levels: (.+)$")
            if count then
                section(lines, "For each " .. count .. " Refine Levels", effect)
            else
                local level
                level, effect = line:match("^At %+(%d+): (.+)$")
                if level then
                    section(lines, "Refine Level +" .. level, effect)
                else
                    local grade
                    grade, effect = line:match("^Grade ([A-D][^:]*): (.+)$")
                    if grade then
                        grades(lines, grade, effect)
                    elseif line:find(" | ", 1, true) then
                        equipmentDetails(lines, line)
                    else
                        lines[#lines + 1] = line
                    end
                end
            end
        end
    end
    return lines
end

local function add(id, name, resource, slots, category, description, costume)
    tbl[id] = {
        unidentifiedDisplayName = "Unidentified " .. category,
        unidentifiedResourceName = resource,
        unidentifiedDescriptionName = { "Can be identified by using a ^990099Magnifier^000000." },
        identifiedDisplayName = name,
        identifiedResourceName = resource,
        identifiedDescriptionName = formatDescription(description),
        slotCount = slots,
        ClassNum = 0,
        costume = costume or false
    }
end

add(28145, "Sky Rush Axe", "Midgard_2h_Axe_JP", 2, "Axe", {
    "Perfect Hit +5. Rush Strike damage +15%.",
    "Each 3 refine levels: ATK +35, hit physical damage +3%.",
    "Each 4 refine levels: Rush Strike damage +7%.",
    "At +7: hit physical damage +25%.",
    "At +9: attack speed +10%, P.ATK +5.",
    "At +11: Rush Strike damage +15%.",
    "Grade D: ATK +5%. C and B: Rush Strike damage +10% each. A: P.ATK +10.",
    "Two-handed Axe | ATK 370 | Weight 500 | Weapon Lv. 5 | Required Lv. 240 | Meister"
})

add(401060, "Rune Crown of the Sky (Spiritualist)", "Midgard_Diadem_JP", 1, "Headgear", {
    "Each 2 refine levels: ATK +3, CRI +2.",
    "Each 3 refine levels: ATK +2%, critical damage +3%.",
    "Each 4 refine levels: Chulho Battering and Hogogong Strike damage +7%.",
    "At +7: ranged physical damage +10%. At +9: P.ATK +5.",
    "At +11: fixed casting time -0.5 seconds.",
    "Grade D: P.ATK +5. C: Hogogong Strike damage +15%.",
    "Grade B: physical damage to all sizes +10%. A: physical damage to all properties +10%.",
    "Upper Headgear | DEF 50 | Weight 0 | Armor Lv. 2 | Required Lv. 240 | Spirit Handler"
})

add(401115, "Sky Rune Crown (Meister)", "Midgard_Diadem_JP", 1, "Headgear", {
    "Each 2 refine levels: ATK +3, HIT +5.",
    "Each 3 refine levels: ATK +2%, melee damage +1%, hit physical damage +3%.",
    "Each 4 refine levels: Powerful Swing and Rush Strike damage +5%.",
    "At +7: melee physical damage +10%. At +9: P.ATK +5.",
    "At +11: after cast delay -10%.",
    "Grade D: P.ATK +5. C: Powerful Swing damage +15%.",
    "Grade B: physical damage to all sizes +10%. A: physical damage to all properties +10%.",
    "Upper Headgear | DEF 50 | Weight 0 | Armor Lv. 2 | Required Lv. 240 | Meister"
})

add(401117, "Sky Rune Crown (Hyper Novice)", "Midgard_Diadem_JP", 1, "Headgear", {
    "Each 2 refine levels: MATK +5.",
    "Each 3 refine levels: MATK +2%, Wind and Ghost magic damage +2%.",
    "Each 4 refine levels: Napalm Vulcan Strike damage +5%.",
    "At +7: Wind and Ghost magic damage +10%. At +9: S.MATK +5.",
    "At +11: fixed casting time -0.5 seconds.",
    "Grade D: S.MATK +5. C: Napalm Vulcan Strike damage +10%.",
    "Grade B: magic damage to all sizes +10%. A: magic damage to all properties +10%.",
    "Upper Headgear | DEF 50 | Weight 0 | Armor Lv. 2 | Required Lv. 240 | Hyper Novice"
})

-- kRO Zero has this ID as a generic Shoes entry with no published tooltip.
add(470229, "Shoes", "Shoes", 0, "Shoes", {
    "Shoes (item 470229)."
})

add(480666, "Costume Herosria Sword", "C_Tris_Sword", 0, "Garment", {
    "A replica sword worn on the back as a costume.",
    "Costume Garment | Weight 0 | Required Lv. 1 | All jobs"
}, true)

add(480669, "Executioner's Cloak", "Glotoneria", 1, "Garment", {
    "CRI +3, C.RATE +10.",
    "Each 2 refine levels: ATK +15, CRI +1, critical damage +3%.",
    "Each 3 refine levels: physical damage to all sizes +4%.",
    "At +7: ATK +5%, P.ATK +7.",
    "At +9: ATK +45, CRI +7, after cast delay -10%.",
    "At +11: melee physical damage +15%.",
    "Grade D: CRI +3, C.RATE +7. C: melee physical damage +10%.",
    "Grade B: POW +5, CON +5. A: C.RATE +7, critical damage +15%.",
    "Garment | DEF 25 | Weight 60 | Armor Lv. 2 | Required Lv. 250 | All jobs"
})

add(480670, "Sharpshooter Muffler", "Sagittarius_Manteau_J", 1, "Garment", {
    "CRI +3, C.RATE +10.",
    "Each 2 refine levels: ATK +15, CRI +1, critical damage +3%.",
    "Each 3 refine levels: physical damage to all sizes +4%.",
    "At +7: ATK +5%, P.ATK +7.",
    "At +9: variable casting time and after cast delay -10%.",
    "At +11: ranged physical damage +15%.",
    "Grade D: CRI +3, C.RATE +7. C: ranged physical damage +10%.",
    "Grade B: POW +5, CON +5. A: C.RATE +7, critical damage +15%.",
    "Garment | DEF 25 | Weight 60 | Armor Lv. 2 | Required Lv. 250 | All jobs"
})

add(480671, "Fighter's Cloak", "Avareco", 1, "Garment", {
    "ATK +5%, P.ATK +12.",
    "Each 2 refine levels: ATK +25, hit physical damage +5%.",
    "Each 3 refine levels: physical damage to all sizes +4%.",
    "At +7: ATK +5%, P.ATK +7.",
    "At +9: variable casting time and after cast delay -10%.",
    "At +11: melee and ranged physical damage +15%.",
    "Grade D: ATK +15, P.ATK +7. C: melee and ranged physical damage +10%.",
    "Grade B: POW +5, CON +5. A: P.ATK +7, hit physical damage +15%.",
    "Garment | DEF 35 | Weight 60 | Armor Lv. 2 | Required Lv. 250 | All jobs"
})

add(480672, "Champion's Cloak", "Gemini_Manteau_J", 1, "Garment", {
    "P.ATK +12, MaxHP +5%.",
    "Each 2 refine levels: ATK +15, MaxHP +1%.",
    "Each 3 refine levels: physical damage to all sizes +4%.",
    "At +7: ATK +5%, P.ATK +7.",
    "At +9: variable casting time and after cast delay -10%.",
    "At +11: melee and ranged physical damage +15%.",
    "Grade D: ATK +15, P.ATK +7. C: melee and ranged physical damage +10%, MaxHP +2%.",
    "Grade B: POW +5, CON +5. A: melee and ranged physical damage +15%, MaxHP +5%.",
    "Garment | DEF 35 | Weight 60 | Armor Lv. 2 | Required Lv. 250 | All jobs"
})

add(480673, "Scholar's Muffler", "Libra_Manteau_J", 1, "Garment", {
    "MATK +5%, S.MATK +12.",
    "Each 2 refine levels: MATK +15, Neutral, Fire, Earth, Water, Wind, Poison and Shadow magic damage +3%.",
    "Each 3 refine levels: magic damage to all sizes +4%.",
    "At +7: MATK +5%, S.MATK +7.",
    "At +9: variable casting time and after cast delay -10%.",
    "At +11: Neutral, Fire, Earth, Water, Wind, Poison and Shadow magic damage +15%.",
    "Grade D: MATK +3%, S.MATK +7. C: listed elemental magic damage +10%.",
    "Grade B: SPL +5, CON +5. A: S.MATK +7, listed elemental magic damage +15%.",
    "Garment | DEF 25 | Weight 60 | Armor Lv. 2 | Required Lv. 250 | All jobs"
})

add(480674, "Wizard's Cloak", "Fafnir_Manteau", 1, "Garment", {
    "MATK +5%, S.MATK +12.",
    "Each 2 refine levels: MATK +15, Fire, Neutral, Holy, Wind, Shadow, Ghost and Undead magic damage +3%.",
    "Each 3 refine levels: magic damage to all sizes +4%.",
    "At +7: MATK +5%, S.MATK +7.",
    "At +9: variable casting time and after cast delay -10%.",
    "At +11: Fire, Neutral, Holy, Wind, Shadow, Ghost and Undead magic damage +15%.",
    "Grade D: MATK +3%, S.MATK +7. C: listed elemental magic damage +10%.",
    "Grade B: SPL +5, CON +5. A: S.MATK +7, listed elemental magic damage +15%.",
    "Garment | DEF 25 | Weight 60 | Armor Lv. 2 | Required Lv. 250 | All jobs"
})

add(500134, "Celestial Napalm Sword", "Midgard_Sword_JP", 2, "Sword", {
    "MATK +230. Variable casting time -5%. Jupitel Thunderstorm damage +15%.",
    "Each 3 refine levels: MATK +30, Wind and Ghost magic damage +2%.",
    "Each 4 refine levels: Napalm Vulcan Strike damage +5%.",
    "At +7: Wind and Ghost magic damage +25%.",
    "At +9: variable casting time -10%, S.MATK +5.",
    "At +11: Jupitel Thunderstorm damage +15%.",
    "Grade D: MATK +5%. C: Jupitel Thunderstorm damage +10%.",
    "Grade B: after cast delay -10%. A: S.MATK +10.",
    "Sword | ATK 100 | Weight 180 | Weapon Lv. 5 | Required Lv. 240 | Hyper Novice"
})

add(550187, "Foxtail of the Sky", "Midgard_Foxtail_JP", 2, "Staff", {
    "Indestructible. CRI +5. Chulho Battering damage +15%.",
    "Each 3 refine levels: ATK +30, critical damage +2%.",
    "Each 4 refine levels: Chulho Battering damage +7%.",
    "At +7: critical damage +25%. At +9: CRI +10, P.ATK +5.",
    "At +11: Chulho Battering damage +15%.",
    "Grade D: ATK +5%. C and B: Chulho Battering damage +10% each. A: P.ATK +10.",
    "Staff | ATK 420 | Weight 200 | Weapon Lv. 5 | Required Lv. 240 | Spirit Handler"
})

add(560086, "Celestial Annihilation", "Midgard_Knuckle_JP", 2, "Knuckle", {
    "Perfect Hit +5. Third Flame Bomb damage +15%.",
    "Each 3 refine levels: ATK +30, MaxHP +2%.",
    "Each 4 refine levels: Third Flame Bomb damage +7%.",
    "At +7: melee physical damage +25%.",
    "At +9: attack speed +10%, P.ATK +5.",
    "At +11: Perfect Hit +5, Third Flame Bomb damage +10%.",
    "Grade D: MaxHP +5%. C: Third Flame Bomb damage +10%.",
    "Grade B: MaxHP +7%. A: P.ATK +10.",
    "Knuckle | ATK 230 | Weight 150 | Weapon Lv. 5 | Required Lv. 240 | Inquisitor"
})

-- rAthena has these drops, but the pinned English client table predates them.
add(1002696, "Old Watering Can", "Old_Watering_Pot", 0, "Item", {
    "An old watering can once used to water young sprouts.",
    "Weight 1"
})
add(1002697, "Rusty Trowel", "Rusty_Trowel", 0, "Item", {
    "A trowel once used to tend young sprouts. It has rusted with age.",
    "Weight 1"
})
