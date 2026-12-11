"""Rebuild UI metadata from the installed Forge and ARPG chest mod sources."""

import json
import re
from pathlib import Path


APP = Path(__file__).resolve().parents[2]
STATE = Path.home() / "AppData/Roaming/Ragnarok Offline/state/mods"
forge_text = (STATE / "affix-forge/npc/affix_drops.txt").read_text(encoding="utf-8")
chest_text = (STATE / "arpg-equipments/db/item_db.yml").read_text(encoding="utf-8")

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

assert all(str(x) in data and all(f"T{tier}" in data[str(x)] for tier in range(1, 7)) for x in range(3, 9))
output = APP / "patches/AffixMetadata.json"
output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
print(f"{len(data)} option IDs -> {output}")
