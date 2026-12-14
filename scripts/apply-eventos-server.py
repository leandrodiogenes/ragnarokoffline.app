"""Eventos nativos e sobrescritas de tabela no servidor (épico 39).

    python apply-eventos-server.py <raiz-do-app> <checkout-do-rathena>

1. NPCs: a biblioteca patches/eventos/server/npc/eventos_lib.txt e cada evento de EVENTOS
   (patches/<evento>/server/npc/*.txt) vão para npc/native_mods/eventos/, na ordem, no
   npc/scripts_custom.conf. A biblioteca entra primeiro.
2. Tabelas: todo patches/*/server/db/item_db_nativo.yml e mob_db_nativo.yml vira um só
   db/re/item_db_nativo.yml / db/re/mob_db_nativo.yml, importados DEPOIS das tabelas base
   (db/item_db.yml e db/mob_db.yml, antes do db/import): servem para mudar só alguns campos
   de um item ou monstro que já existe, ou criar um novo.
Idempotente. Chamado pelo bake-bounty-image.py e pelo apply-server-mods.sh. Doc: ro-source/docs/eventos/GUIA.md.
"""
from pathlib import Path
import sys

EVENTOS = ['halloween']

root, server = map(Path, sys.argv[1:3])
patches = root / 'patches'

# --- NPCs
files = [(patches / 'eventos/server/npc/eventos_lib.txt', 'eventos_lib.txt')]
for name in EVENTOS:
    for src in sorted((patches / name / 'server/npc').glob('*.txt')):
        files.append((src, f'{name}/{src.name}'))
lines = []
for src, rel in files:
    target = server / 'npc/native_mods/eventos' / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(src.read_bytes().replace(b'\r\n', b'\n'))
    lines.append(f'npc: npc/native_mods/eventos/{rel}')
conf = server / 'npc/scripts_custom.conf'
if conf.is_file():
    text = conf.read_text(encoding='utf-8')
    for line in lines:
        if line not in text:
            text = text.rstrip() + '\n' + line + '\n'
    conf.write_text(text, encoding='utf-8', newline='\n')

# --- Tabelas
HEADERS = {'item_db': ('ITEM_DB', 3), 'mob_db': ('MOB_DB', 5)}
for table, (kind, version) in HEADERS.items():
    parts = sorted(patches.glob(f'*/server/db/{table}_nativo.yml'))
    body = ''.join(f'# --- {p.relative_to(root).as_posix()}\n' + p.read_text(encoding='utf-8').rstrip() + '\n' for p in parts)
    out = server / f'db/re/{table}_nativo.yml'
    out.write_text(f'# Gerado por scripts/apply-eventos-server.py: não editar aqui.\n'
                   f'Header:\n  Type: {kind}\n  Version: {version}\n\nBody:\n{body}',
                   encoding='utf-8', newline='\n')
    root_db = server / f'db/{table}.yml'
    text = root_db.read_text(encoding='utf-8')
    entry = f'  - Path: db/re/{table}_nativo.yml\n    Mode: Renewal\n'
    if entry not in text:
        anchor = f'  - Path: db/import/{table}.yml'
        if anchor not in text:
            sys.exit(f'sem {anchor} em {root_db}')
        text = text.replace(anchor, entry + anchor, 1)
        root_db.write_text(text, encoding='utf-8', newline='\n')

print('installed native events:', ', '.join(['eventos_lib'] + EVENTOS))
