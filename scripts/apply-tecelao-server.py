"""Põe os itens do Tecelão (épico 91) nas tabelas base de um checkout do rAthena.

    python apply-tecelao-server.py <raiz-do-app> <checkout-do-rathena>

Mesmo caminho do Ferreiro (apply-ferreiro-server.py). Os dados saem de docs/tecelao/gerar.py (patches/tecelao/server/). Pode rodar de novo sobre a
imagem já assada: cada parte troca a versão anterior.
  db/re e db/pre-re/item_db.yml   fios e tecidos
  db/re/map_drops.yml             o fio de cada monstro, nos mapas em que ele nasce (a chance é acertada pelo módulo, tecelao.cpp)
Chamado pelo bake-bounty-image.py (jogo instalado), pelo apply-server-mods.sh (CI) e pelo test-schema.sh.
"""
from pathlib import Path
import json
import re
import sys

root, server = map(Path, sys.argv[1:])
files = root / 'patches/tecelao/server'
BEGIN, END = 'Tecelão (épico 91): começo', 'Tecelão (épico 91): fim'


def write(path, text, old):
    if text != old:
        path.write_text(text, encoding='utf-8', newline='\n')


body = (files / 'db/item_db.yml').read_text(encoding='utf-8').split('Body:\n', 1)[1].rstrip()
for era in ('re', 'pre-re'):
    path = server / 'db' / era / 'item_db.yml'
    old = path.read_text(encoding='utf-8')
    text = re.sub(rf'  # {re.escape(BEGIN)}\n.*?  # {re.escape(END)}\n', '', old, flags=re.S)
    if text.count('\nFooter:') != 1:
        sys.exit(f'apply-tecelao-server: esperava um Footer em {path}, achei {text.count(chr(10) + "Footer:")}')
    head = '\n' if re.search(r'^Body:\s*$', text, re.M) else '\nBody:\n'
    write(path, text.replace('\nFooter:', f'{head}  # {BEGIN}\n{body}\n  # {END}\nFooter:', 1), old)

drops = json.loads((files / 'map_drops.json').read_text(encoding='utf-8'))
path = server / 'db/re/map_drops.yml'
old = path.read_text(encoding='utf-8')
if not re.search(r'^Body:\s*$', old, re.M):
    sys.exit('apply-tecelao-server: map_drops.yml sem Body')
text = re.sub(rf'# {re.escape(BEGIN)}\n.*?# {re.escape(END)}\n', '', old, flags=re.S)
rows = ''.join(f'  - Map: {m}\n    SpecificDrops:\n      - Monster: {mob}\n        Drops:\n          - Index: 92\n            Item: {item}\n            Rate: {rate}\n' for m, mob, item, rate in drops)
write(path, f'{text.rstrip()}\n# {BEGIN}\n{rows.rstrip()}\n# {END}\n', old)

print('installed Tecelão server content')
