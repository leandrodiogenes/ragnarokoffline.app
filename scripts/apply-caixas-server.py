"""Põe os itens das caixas do épico 50 (#699-#702) na tabela base de itens de um checkout do rAthena.

    python apply-caixas-server.py <raiz-do-app> <checkout-do-rathena>

Mesmo caminho dos Cartões de EXP (apply-expcard-server.py): o db/import é sobrescrito pelos mods a cada start, então
item nativo fica no db/re e no db/pre-re. Cada item de patches/caixas/server/db/item_db.yml (gerado por
scripts/caixas-gen.py) entra uma vez; se já existe (pelo AegisName), o bloco é trocado pelo atual. O sorteio é do
módulo `caixas` do Midgard (caixas.hpp), sem NPC. Chamado pelo bake-bounty-image.py e pelo apply-server-mods.sh.
Doc: ro-source/CAIXAS-PROJECT.md.
"""
from pathlib import Path
import re
import sys

root, server = map(Path, sys.argv[1:])
files = root / 'patches/caixas/server'

files = root / 'patches/caixas/server'
NL = chr(10)

body = (files / 'db/item_db.yml').read_text(encoding='utf-8').split('Body:\n', 1)[1].rstrip()
body = body.split(NL + 'Footer:', 1)[0].rstrip()  # o rodapé do arquivo das caixas nunca entra (dois Footer = o rAthena só lê o 1º)
# Blocos "  - Id: ..." com os comentários que vêm antes deles.
blocks = re.split(r'\n(?=  - Id:)', body)
items = []
for block in blocks:
    aegis = re.search(r'^\s+AegisName: (\S+)\s*$', block, re.M)
    if aegis:
        items.append((aegis.group(1), block))
if not items:
    sys.exit('apply-caixas-server: nenhum item em patches/caixas/server/db/item_db.yml')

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
    # Conserta o item_db de um bake de 2026-12-15 que levou o Footer das caixas junto: fica só o último Footer.
    stray = NL + 'Footer:' + NL + '  Imports:' + NL + '    - Path: db/import/item_db.yml' + NL
    if text.count(NL + 'Footer:') > 1 and stray in text:
        text = text.replace(stray, NL, 1)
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
    if text.count(NL + 'Footer:') != 1 or 'item_db_equip.yml' not in text and era == 're':  # dois Footer = todo item vira Apple
        sys.exit(f'apply-caixas-server: {path} ficaria com {text.count(NL + "Footer:")} Footer; nada gravado')
    if text != before:
        path.write_text(text, encoding='utf-8', newline='\n')

# NPCs da loja de cash nativa (fase 4): npc/native_mods/caixas/ (fora do mount dos mods, como os Cartões de EXP).
target = server / 'npc/native_mods/caixas/loja.txt'
target.parent.mkdir(parents=True, exist_ok=True)
target.write_bytes((files / 'npc/loja.txt').read_bytes().replace(bytes([13, 10]), bytes([10])))
conf = server / 'npc/scripts_custom.conf'
if conf.is_file():
    source = conf.read_text(encoding='utf-8')
    line = 'npc: npc/native_mods/caixas/loja.txt'
    if line not in source:
        conf.write_text(source.rstrip() + NL + line + NL, encoding='utf-8', newline=NL)
print('installed caixas (épico 50) server content')
