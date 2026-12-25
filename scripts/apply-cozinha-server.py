"""Põe os itens próprios da Cozinha (épico 81, #1250) nas tabelas base de um checkout do rAthena.

    python apply-cozinha-server.py <raiz-do-app> <checkout-do-rathena>

Mesmo caminho da Caixa de Itens (apply-caixa-server.py): o db/import é dos mods, então o que é nativo fica no db/re. Os dados saem de
docs/cozinha/gerar.py (patches/cozinha/server/). Pode rodar de novo sobre a imagem já assada: cada parte troca a versão anterior.
  db/re e db/pre-re/item_db.yml   temperos, comidas e poções
  db/re/map_drops.yml             tempero raro de cada região (em todo monstro do mapa; não muda com a taxa de drop do servidor)
  db/re/produce_db.txt            as três poções, pela Pharmacy 10
Chamado pelo bake-bounty-image.py (jogo instalado), pelo apply-server-mods.sh (CI) e pelo test-schema.sh.
"""
from pathlib import Path
import json
import re
import sys

root, server = map(Path, sys.argv[1:])
files = root / 'patches/cozinha/server'
BEGIN, END = 'Cozinha (#1250): começo', 'Cozinha (#1250): fim'


def write(path, text, old):
    if text != old:
        path.write_text(text, encoding='utf-8', newline='\n')


def own_block(path, comment, body):
    """Troca (ou põe no fim) o nosso bloco, entre dois comentários."""
    old = path.read_text(encoding='utf-8')
    text = re.sub(rf'{re.escape(comment)} {re.escape(BEGIN)}\n.*?{re.escape(comment)} {re.escape(END)}\n', '', old, flags=re.S)
    write(path, f'{text.rstrip()}\n{comment} {BEGIN}\n{body.rstrip()}\n{comment} {END}\n', old)


# ---- itens
body = (files / 'db/item_db.yml').read_text(encoding='utf-8').split('Body:\n', 1)[1].rstrip()
for era in ('re', 'pre-re'):
    path = server / 'db' / era / 'item_db.yml'
    old = path.read_text(encoding='utf-8')
    text = re.sub(rf'  # {re.escape(BEGIN)}\n.*?  # {re.escape(END)}\n', '', old, flags=re.S)
    if text.count('\nFooter:') != 1:
        sys.exit(f'apply-cozinha-server: esperava um Footer em {path}, achei {text.count(chr(10) + "Footer:")}')
    head = '\n' if re.search(r'^Body:\s*$', text, re.M) else '\nBody:\n'
    write(path, text.replace('\nFooter:', f'{head}  # {BEGIN}\n{body}\n  # {END}\nFooter:', 1), old)

# ---- temperos por mapa
drops = json.loads((files / 'map_drops.json').read_text(encoding='utf-8'))
path = server / 'db/re/map_drops.yml'
if not re.search(r'^Body:\s*$', path.read_text(encoding='utf-8'), re.M):
    sys.exit('apply-cozinha-server: map_drops.yml sem Body')
own_block(path, '#', ''.join(f'  - Map: {m}\n    GlobalDrops:\n      - Index: 90\n        Item: {item}\n        Rate: {rate}\n' for m, item, rate in drops))

# ---- poções da Alquimia
path = server / 'db/re/produce_db.txt'
own_block(path, '//', (files / 'produce_db.txt').read_text(encoding='utf-8'))
ids = [line.split(',')[0] for line in path.read_text(encoding='utf-8').splitlines() if line[:1].isdigit()]
if len(ids) != len(set(ids)):
    sys.exit('apply-cozinha-server: número repetido no produce_db.txt')

print('installed Cozinha server content')
