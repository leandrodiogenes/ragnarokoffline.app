"""Rebuild UI metadata from the installed Forge and ARPG chest mod sources."""

import json
import re
from pathlib import Path


APP = Path(__file__).resolve().parents[2]
STATE = Path("J:/Games/Ragnarok/dados/state/mods")
forge_text = (STATE / "affix-forge/npc/affix_drops.txt").read_text(encoding="utf-8")
# Scripts originais das Caixas ARPG (desde o épico 50 elas abrem pelo servidor): cópia guardada em patches/caixas.
chest_text = (APP / "patches/caixas/arpg_item_db_mod.yml").read_text(encoding="utf-8")

data = {}
for match in re.finditer(
    r"callsub L_Add,\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+);",
    forge_text,
):
    oid, tier, low, high, kind, item_type, cap, group = map(int, match.groups())
    data[str(oid)] = {"forge": [tier, low, high, kind, cap]}

for tier in range(1, 7):
    start = re.search(rf"^  - Id: 5500{tier - 1}\s*$", chest_text, re.M)
    if not start:
        raise ValueError(f"ARPG chest T{tier} missing")
    end = re.search(r"^  - Id: \d+\s*$", chest_text[start.end():], re.M)
    block = chest_text[start.end():start.end() + end.start()] if end else chest_text[start.end():]
    cases = []
    for line in block.splitlines():
        case_ids = re.findall(r"\bcase\s+(\d+)\s*:", line)
        if case_ids:
            cases = [int(x) for x in case_ids]
        roll = re.search(r"\.\@OptVal\[\.\@i\]\s*=\s*rand\((\d+),\s*(\d+)\)", line)
        if roll and cases:
            low, high = map(int, roll.groups())
            for oid in cases:
                data.setdefault(str(oid), {})[f"T{tier}"] = [low, high]
            cases = []
    level_roll = re.search(
        r"\.@OptID\[3\]\s*=\s*500;\s*\.@OptVal\[3\]\s*=\s*rand\((\d+),\s*(\d+)\)",
        block,
    )
    if level_roll:
        data.setdefault("500", {})[f"T{tier}"] = list(map(int, level_roll.groups()))
    if 'callfunc("F_AffixBreakproofOption", .@rolled_item)' in block:
        for oid in (185, 186, 501, 502, 503, 504):
            data.setdefault(str(oid), {})[f"T{tier}"] = [0, 0]
    if '.@OptID[3] = 505;' in block:
        data.setdefault("505", {})[f"T{tier}"] = [0, 0]

# Nome de cada afixo, para o client não depender do .lub servido como asset (cache de 24 h: um navegador
# comum fica com a tabela antiga e mostra "UNKNOWN RANDOM OPTION" para 500-505). AffixRarity soma ao DB.
names_text = (STATE / "affix-forge/data/luafiles514/lua files/datainfo/addrandomoptionnametable.lub").read_text(encoding="utf-8")
for oid, name in re.findall(r'^\s*\[(\d+)\]\s*=\s*"([^"]*)"', names_text, re.M):
    if oid in data:
        data[oid]["name"] = name

# Teto do valor (#292, #319): o afixo nesse valor ou acima é "perfeito". Fonte única para o client (AffixRarity lê
# `ceil`) e para o servidor (affix_ceiling.hpp, proteção de afixo perfeito no item_guard).
# Teto = maior máximo das Caixas ARPG T1-T6; afixo só da Forge usa o cap dela (kind 2 sem cap: o máximo da faixa).
# Sem variação de valor (efeito fixo) = sem teto.
def ceiling(entry):
    ranges = [entry[f"T{tier}"] for tier in range(1, 7) if f"T{tier}" in entry]
    if ranges:
        low, high = min(r[0] for r in ranges), max(r[1] for r in ranges)
        return high if low < high else 0
    if "forge" in entry:
        _, low, high, kind, cap = entry["forge"]
        top = (min(high, cap) if cap > 0 else high) if kind == 2 else cap
        return top if high > 0 and top > low else 0
    return 0


for entry in data.values():
    if ceiling(entry):
        entry["ceil"] = ceiling(entry)

# #1885: maior valor que alguma fonte alcança (`top`, só quando fica abaixo do teto) e o maior que um monstro dá (`mob`). Saem da tabela medida
# em ro-source/docs/AFIXOS-LIMITES.md (Forge no monstro de maior nível, Caixas e drop nativo); a porcentagem das proteções conta sobre o `top`.
number = lambda text: int((re.findall(r"\d+", text) or [0])[0])
for line in (APP.parent / "docs/AFIXOS-LIMITES.md").read_text(encoding="utf-8").splitlines():
    cells = [c.strip() for c in line.split("|")]
    if len(cells) < 9 or not cells[1].isdigit() or not data.get(cells[1], {}).get("ceil"):
        continue
    entry, top = data[cells[1]], number(cells[7])
    if 0 < top < entry["ceil"]:
        entry["top"] = top
    entry["mob"] = max(number(cells[4]), number(cells[6]))

assert all(str(x) in data and all(f"T{tier}" in data[str(x)] for tier in range(1, 7)) for x in range(3, 9))
output = APP / "patches/AffixMetadata.json"
output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
print(f"{len(data)} option IDs -> {output}")

rows = sorted((int(k), v["ceil"], v.get("top", v["ceil"])) for k, v in data.items() if v.get("ceil"))
tiers = sorted((int(k), int(v["forge"][0])) for k, v in data.items() if v.get("forge") and 0 < int(v["forge"][0]) < 5)
header = APP / "third-party/midgard/files/src/map/midgard/affix_ceiling.hpp"
header.write_text(
    "// Midgard -- teto do valor de cada afixo (#319). GERADO por scripts/mochila/affix_metadata.py: não edite à mão.\n"
    "// Mesmo número do client (AffixMetadata.json, campo ceil): valor >= teto = afixo perfeito.\n\n"
    "#ifndef MIDGARD_AFFIX_CEILING_HPP\n#define MIDGARD_AFFIX_CEILING_HPP\n\n"
    "#include <algorithm>\n#include <iterator>\n\n#include <common/cbasetypes.hpp>\n\nnamespace midgard {\n\n"
    "struct s_affix_ceiling { int32 id; int32 ceil; int32 top; };  ///< top: o maior valor que alguma fonte do jogo alcança (#1885)\n\n"
    "inline constexpr s_affix_ceiling AFFIX_CEILINGS[] = {\n"
    + "".join(f"\t{{ {i}, {c}, {t} }},\n" for i, c, t in rows)
    + "};\n\n"
    "/// Teto do afixo; 0 = efeito fixo ou sem dado (nunca perfeito).\n"
    "inline int32 affix_ceiling(int32 id) {\n"
    "\tconst auto end = std::end(AFFIX_CEILINGS);\n"
    "\tconst auto it = std::lower_bound(std::begin(AFFIX_CEILINGS), end, id, [](const s_affix_ceiling& a, int32 v) { return a.id < v; });\n"
    "\treturn it != end && it->id == id ? it->ceil : 0;\n"
    "}\n"
    "/// Maior valor que alguma fonte alcança, nunca acima do teto; 0 = efeito fixo ou sem dado.\n"
    "inline int32 affix_top(int32 id) {\n"
    "\tconst auto end = std::end(AFFIX_CEILINGS);\n"
    "\tconst auto it = std::lower_bound(std::begin(AFFIX_CEILINGS), end, id, [](const s_affix_ceiling& a, int32 v) { return a.id < v; });\n"
    "\treturn it != end && it->id == id ? it->top : 0;\n"
    "}\n\n"
    "/// Raridade de cada afixo (1 Comum .. 4 Épico; a mesma do AffixRarity.tierOf do client, forge[0]). Filtro de Loot (épico 48).\n"
    "struct s_affix_tier { int32 id; int32 tier; };\n\n"
    "inline constexpr s_affix_tier AFFIX_TIERS[] = {\n"
    + "".join(f"\t{{ {i}, {t} }},\n" for i, t in tiers)
    + "};\n\n"
    "/// Raridade do afixo; 0 = sem dado.\n"
    "inline int32 affix_tier(int32 id) {\n"
    "\tconst auto end = std::end(AFFIX_TIERS);\n"
    "\tconst auto it = std::lower_bound(std::begin(AFFIX_TIERS), end, id, [](const s_affix_tier& a, int32 v) { return a.id < v; });\n"
    "\treturn it != end && it->id == id ? it->tier : 0;\n"
    "}\n\n}  // namespace midgard\n\n#endif  // MIDGARD_AFFIX_CEILING_HPP\n",
    encoding="utf-8", newline="\n")
print(f"{len(rows)} tetos e {len(tiers)} raridades -> {header}")
