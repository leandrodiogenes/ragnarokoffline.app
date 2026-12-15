"""Põe os Cartões de EXP nativos (épico 47, #649) na tabela base de itens de um checkout do rAthena.

    python apply-expcard-server.py <raiz-do-app> <checkout-do-rathena>

Mesmo caminho da Caixa de Itens (apply-caixa-server.py): o db/import é sobrescrito pelos mods a cada start,
então item nativo fica no db/re e no db/pre-re. Cada item de patches/expcard/server/db/item_db.yml
(gerado por expcard-gen.py) entra uma vez; se já existe (pelo AegisName), o bloco é trocado pelo atual.
Também copia o NPC expcard_ctrl. Chamado pelo bake-bounty-image.py (jogo instalado) e pelo apply-server-mods.sh (CI).
Substitui o mod exp-card do registry (desligue-o no disabled.txt). Doc: ro-source/docs/midgard/GUIA.md, backlog #649.
"""
from pathlib import Path
import re
import sys

root, server = map(Path, sys.argv[1:])
files = root / 'patches/expcard/server'

body = (files / 'db/item_db.yml').read_text(encoding='utf-8').split('Body:\n', 1)[1].rstrip()
# Blocos "  - Id: ..." com os comentários que vêm antes deles.
blocks = re.split(r'\n(?=  - Id:)', body)
items = []
for block in blocks:
    aegis = re.search(r'^\s+AegisName: (\S+)\s*$', block, re.M)
    if aegis:
        items.append((aegis.group(1), block))
if not items:
    sys.exit('apply-expcard-server: nenhum item em patches/expcard/server/db/item_db.yml')

def item_span(text, aegis):
    '''(início, fim) do bloco do item no Body: as linhas de comentário logo acima do "- Id:" até o próximo item ou o Footer.'''
    m = re.search(rf'^\s+AegisName: {re.escape(aegis)}\s*$', text, re.M)
    if not m:
        return None
    start = text.rfind('\n  - Id:', 0, m.start()) + 1
    while True:  # comentários do próprio item, logo acima
        prev = text.rfind('\n', 0, start - 1) + 1
        if start > 0 and text[prev:start].startswith('  #'):
            start = prev
        else:
            break
    ends = [i for i in (text.find('\n  - Id:', m.end()), text.find('\n  #', m.end()), text.find('\nFooter:', m.end())) if i >= 0]
    return start, min(ends) + 1


for era in ('re', 'pre-re'):
    path = server / 'db' / era / 'item_db.yml'
    if not path.is_file():
        sys.exit(f'tabela de itens do rAthena ausente: {path}')
    text = path.read_text(encoding='utf-8')
    before = text
    add = []
    for aegis, block in items:
        span = item_span(text, aegis)
        if span:  # já instalado: troca pelo bloco atual (o bake relê a imagem já assada)
            text = text[:span[0]] + block.strip('\n') + '\n' + text[span[1]:]
        else:
            add.append(block)
    if add:
        if '\nFooter:' not in text:
            sys.exit(f'sem seção Footer em {path}')
        head = '\n' if re.search(r'^Body:\s*$', text, re.M) else '\nBody:\n'
        text = text.replace('\nFooter:', head + '\n'.join(add) + '\nFooter:', 1)
    if text != before:
        path.write_text(text, encoding='utf-8', newline='\n')

# NPC expcard_ctrl: npc/native_mods/expcard/ (fora do mount dos mods, como o Warehouse Manager).
target = server / 'npc/native_mods/expcard/expcard.txt'
target.parent.mkdir(parents=True, exist_ok=True)
target.write_bytes((files / 'npc/expcard.txt').read_bytes().replace(b'\r\n', b'\n'))
conf = server / 'npc/scripts_custom.conf'
if conf.is_file():
    source = conf.read_text(encoding='utf-8')
    line = 'npc: npc/native_mods/expcard/expcard.txt'
    if line not in source:
        conf.write_text(source.rstrip() + '\n' + line + '\n', encoding='utf-8', newline='\n')

print('installed Exp Cards (expcard) server content')
