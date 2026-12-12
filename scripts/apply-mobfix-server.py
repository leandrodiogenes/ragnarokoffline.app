"""Correções de dado na tabela base de monstros (db/re/mob_db_world.yml) de um checkout do rAthena.

    python apply-mobfix-server.py <raiz-do-app> <checkout-do-rathena>

#386: as 4 gramas do jardim do hero_dun1 (21895-21898) vieram sem EXP no Divine Pride e o gerador do
mob_db_world.yml preencheu com a mediana dos vizinhos (862.387 de EXP base), sem os modos de planta.
Com 10 de HP, morriam com um golpe e davam essa EXP toda. Aqui elas viram plantas como a Red Plant:
Ai 06, só 1 de dano por golpe (Ignore*), imunes a empurrão e sem EXP.

Idempotente: o bloco de cada monstro é reescrito do mesmo jeito a cada rodada. Chamado pelo
bake-bounty-image.py (jogo instalado) e pelo apply-server-mods.sh (CI). Doc: docs/midgard/GUIA.md (Atlas).
"""
from pathlib import Path
import re
import sys

PLANTS = ['HEROS_R_PLANT', 'HEROS_Y_PLANT', 'HEROS_B_PLANT', 'HEROS_W_PLANT']
MODES = ('    Ai: 06\n'
         '    Modes:\n'
         '      IgnoreMagic: true\n'
         '      IgnoreMelee: true\n'
         '      IgnoreMisc: true\n'
         '      IgnoreRanged: true\n'
         '      KnockBackImmune: true\n')
NOTE = '    # Ragnarok Offline (#386): planta como a Red Plant, sem EXP (a mediana do gerador dava 862.387 com HP 10)\n'

server = Path(sys.argv[2])
path = server / 'db/re/mob_db_world.yml'
text = path.read_text(encoding='utf-8')


def plant(block):
    block = re.sub(r'^    # Ragnarok Offline \(#386\).*\n', '', block, flags=re.M)
    block = re.sub(r'^    (Ai|Class): .*\n', '', block, flags=re.M)
    block = re.sub(r'^    Modes:\n(?:      .*\n)*', '', block, flags=re.M)
    block = re.sub(r'^    (BaseExp|JobExp): \d+\n', '', block, flags=re.M)
    block = re.sub(r'(^    Name: .*\n)', lambda m: m.group(1) + NOTE, block, count=1, flags=re.M)
    if '\n    Drops:\n' in block:
        return block.replace('\n    Drops:\n', '\n' + MODES + '    Drops:\n', 1)
    return block.rstrip('\n') + '\n' + MODES


for aegis in PLANTS:
    m = re.search(r'^  - Id: \d+\n    AegisName: ' + aegis + r'\n(?:(?!  - Id: ).*\n)*', text, re.M)
    if m is None:
        sys.exit(f'apply-mobfix-server: {aegis} não está em {path}')
    text = text[:m.start()] + plant(m.group(0)) + text[m.end():]

path.write_text(text, encoding='utf-8', newline='\n')
print(f'apply-mobfix-server: {len(PLANTS)} plantas do hero_dun1 corrigidas em {path}')
