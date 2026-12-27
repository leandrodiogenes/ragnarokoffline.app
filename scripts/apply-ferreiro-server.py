"""Põe os itens do Ferreiro (épico 88) nas tabelas base de um checkout do rAthena.

    python apply-ferreiro-server.py <raiz-do-app> <checkout-do-rathena>

Mesmo caminho da Cozinha (apply-cozinha-server.py). Os dados saem de docs/ferreiro/gerar_itens.py (patches/ferreiro/server/). Pode rodar de novo sobre a
imagem já assada: cada parte troca a versão anterior.
  db/re e db/pre-re/item_db.yml   minérios, lingotes e Titan Core
  db/re/map_drops.yml             minério de cada mapa (em todo monstro dele; não muda com a taxa de drop do servidor)
As matérias-primas da Alquimia vêm com os itens da Cozinha. O Titan Core cai pelo módulo (ferreiro_kill).
Chamado pelo bake-bounty-image.py (jogo instalado), pelo apply-server-mods.sh (CI) e pelo test-schema.sh.
"""
from pathlib import Path
import json
import re
import sys

root, server = map(Path, sys.argv[1:])
files = root / 'patches/ferreiro/server'
BEGIN, END = 'Ferreiro (épico 88): começo', 'Ferreiro (épico 88): fim'


def write(path, text, old):
    if text != old:
        path.write_text(text, encoding='utf-8', newline='\n')


body = (files / 'db/item_db.yml').read_text(encoding='utf-8').split('Body:\n', 1)[1].rstrip()
for era in ('re', 'pre-re'):
    path = server / 'db' / era / 'item_db.yml'
    old = path.read_text(encoding='utf-8')
    text = re.sub(rf'  # {re.escape(BEGIN)}\n.*?  # {re.escape(END)}\n', '', old, flags=re.S)
    if text.count('\nFooter:') != 1:
        sys.exit(f'apply-ferreiro-server: esperava um Footer em {path}, achei {text.count(chr(10) + "Footer:")}')
    head = '\n' if re.search(r'^Body:\s*$', text, re.M) else '\nBody:\n'
    write(path, text.replace('\nFooter:', f'{head}  # {BEGIN}\n{body}\n  # {END}\nFooter:', 1), old)

drops = json.loads((files / 'map_drops.json').read_text(encoding='utf-8'))
path = server / 'db/re/map_drops.yml'
old = path.read_text(encoding='utf-8')
if not re.search(r'^Body:\s*$', old, re.M):
    sys.exit('apply-ferreiro-server: map_drops.yml sem Body')
text = re.sub(rf'# {re.escape(BEGIN)}\n.*?# {re.escape(END)}\n', '', old, flags=re.S)
rows = ''.join(f'  - Map: {m}\n    GlobalDrops:\n      - Index: 91\n        Item: {item}\n        Rate: {rate}\n' for m, item, rate in drops)
write(path, f'{text.rstrip()}\n# {BEGIN}\n{rows.rstrip()}\n# {END}\n', old)

print('installed Ferreiro server content')
