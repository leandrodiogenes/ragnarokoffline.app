"""Sprite dos monstros que faltam no MonsterTable.js: sem a linha, o client desenha um escorpião (#1043).

Dados em patches/MonsterTableExtra.json, gerados pelo monster_table_gen.py. Só completa: ID que o MonsterTable.js já tem
fica como está (se o upstream passar a cadastrar um deles, vale o dele).
"""
import json
import re
import sys
from pathlib import Path

GUARD = 'monstros (#1043)'


def apply(root: Path, rb: Path) -> None:
    path = rb / 'src/DB/Monsters/MonsterTable.js'
    raw = path.read_bytes().decode('utf-8')
    s = raw.replace('\r\n', '\n')
    if GUARD in s:
        return
    have = set(re.findall(r"^\s*(\d+):", s, re.M))
    extra = json.loads((root / 'patches/MonsterTableExtra.json').read_text(encoding='utf-8'))
    rows = [f"\t{mob}: '{name}'" for mob, name in extra.items() if mob not in have]
    body = s.rstrip()
    if not body.endswith('\n};'):
        sys.exit('monstros: fim do MonsterTable.js mudou')
    if not rows:
        return
    body = body[:-len('\n};')].rstrip(',')
    s = f"{body},\n\n\t// {GUARD}: gerado por scripts/mochila/monster_table_gen.py\n" + ',\n'.join(rows) + '\n};\n'
    path.write_text(s, encoding='utf-8', newline='\r\n' if '\r\n' in raw else '\n')
