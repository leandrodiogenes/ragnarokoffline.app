"""ARPG nativo (épico 50, fase 3b, #714): o que o mod arpg-equipments punha no servidor, sem o mod.

    python apply-arpg-server.py <raiz-do-app> <checkout-do-rathena>

- Itens 55000-55005 (Caixas ARPG, abrem pelo módulo caixas) e 56000-56005 (Essence e pergaminhos) no db/re e no db/pre-re
  (patches/arpg/server/db/item_db.yml), como os Cartões de EXP: o db/import é dos mods e é refeito a cada start.
- Regras do mapa do hub (patches/arpg/server/npc/*.txt) em npc/native_mods/arpg/. Os NPCs moram no Editor de NPCs (#1506,
  npcedit_hub.hpp). O mapa arpg_hub é um mapa nativo (patches/mapas/arpg_hub, apply-mapas-server.py).
- Afixos: as 249 opções do mod existem na tabela base do rAthena, mas 6 o mod define com outro efeito (resistência no lugar
  de dano). Para os itens que o jogador já tem continuarem iguais, essas 6 ficam como no mod (ARPG_OPTIONS abaixo).
O grupo de afixos 200 (GLOBAL_POOL) do mod não é usado por nada e não vem. Chamado pelo bake-bounty-image.py e pelo
apply-server-mods.sh. Doc: ro-source/CAIXAS-PROJECT.md.
"""
from pathlib import Path
import re
import sys

root, server = map(Path, sys.argv[1:])
files = root / 'patches/arpg/server'
NL = chr(10)

# Opções que o mod define diferente da base (efeito de hoje dos itens do jogador). Id -> script do mod.
ARPG_OPTIONS = {
    35: 'for(.@i = Ele_Water; .@i < Ele_Undead; ++.@i)' + NL + '  bonus2 bSubEle,.@i,getrandomoptinfo(ROA_VALUE);',
    149: 'bonus2 bSubClass,Class_Normal,getrandomoptinfo(ROA_VALUE);',
    150: 'bonus2 bSubClass,Class_Boss,getrandomoptinfo(ROA_VALUE);',
    160: 'bonus2 bSubSize,Size_Small,getrandomoptinfo(ROA_VALUE);',
    161: 'bonus2 bSubSize,Size_Medium,getrandomoptinfo(ROA_VALUE);',
    162: 'bonus2 bSubSize,Size_Large,getrandomoptinfo(ROA_VALUE);',
}

# ---------------------------------------------------------------- itens
body = (files / 'db/item_db.yml').read_text(encoding='utf-8').split('Body:' + NL, 1)[1].split(NL + 'Footer:', 1)[0].rstrip()
blocks = re.split(r'\n(?=  - Id:)', body)
items = []
for block in blocks:
    aegis = re.search(r'^\s+AegisName: (\S+)\s*$', block, re.M)
    if aegis:
        items.append((aegis.group(1), block))
if len(items) != 12:
    sys.exit(f'apply-arpg-server: esperava 12 itens, achei {len(items)}')


def item_span(text, aegis):
    m = re.search(rf'^\s+AegisName: {re.escape(aegis)}\s*$', text, re.M)
    if not m:
        return None
    start = text.rfind(NL + '  - Id:', 0, m.start()) + 1
    while True:
        prev = text.rfind(NL, 0, start - 1) + 1
        if start > 0 and text[prev:start].startswith('  #'):
            start = prev
        else:
            break
    ends = [i for i in (text.find(NL + '  - Id:', m.end()), text.find(NL + '  #', m.end()), text.find(NL + 'Footer:', m.end())) if i >= 0]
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
        if span:
            text = text[:span[0]] + block.strip(NL) + NL + text[span[1]:]
        else:
            add.append(block)
    if add:
        if NL + 'Footer:' not in text:
            sys.exit(f'sem seção Footer em {path}')
        head = NL if re.search(r'^Body:\s*$', text, re.M) else NL + 'Body:' + NL
        text = text.replace(NL + 'Footer:', head + NL.join(add) + NL + 'Footer:', 1)
    if text.count(NL + 'Footer:') != 1:  # dois Footer = todo item vira Apple
        sys.exit(f'apply-arpg-server: {path} ficaria com {text.count(NL + "Footer:")} Footer; nada gravado')
    if text != before:
        path.write_text(text, encoding='utf-8', newline=NL)

# ---------------------------------------------------------------- afixos
for era in ('re', 'pre-re'):
    path = server / 'db' / era / 'item_randomopt_db.yml'
    if not path.is_file():  # o bake precisa extrair o arquivo (TOUCHED); sem ele os afixos dos itens mudariam de efeito
        if era == 're':
            sys.exit(f'apply-arpg-server: {path} ausente; os afixos do ARPG não podem ficar de fora')
        continue
    text = path.read_text(encoding='utf-8')
    before = text
    for oid, script in ARPG_OPTIONS.items():
        m = re.search(rf'^  - Id: {oid}\n(?:    (?!Script:).*\n)*    Script: \|\n((?:      .*\n)+)', text, re.M)
        if not m:
            sys.exit(f'apply-arpg-server: opção {oid} não encontrada em {path}')
        want = ''.join('      ' + line + NL for line in script.split(NL))
        if m.group(1) != want:
            text = text[:m.start(1)] + want + text[m.end(1):]
    if text != before:
        path.write_text(text, encoding='utf-8', newline=NL)

# ---------------------------------------------------------------- NPCs
target = server / 'npc/native_mods/arpg'
target.mkdir(parents=True, exist_ok=True)
names = sorted(p.name for p in (files / 'npc').glob('*.txt'))
for name in names:
    (target / name).write_bytes((files / 'npc' / name).read_bytes().replace(bytes([13, 10]), bytes([10])))
conf = server / 'npc/scripts_custom.conf'
if not conf.is_file():  # sem o conf, os NPCs ficariam copiados e nunca carregariam
    sys.exit(f'apply-arpg-server: {conf} ausente; NPCs do ARPG não registrados')
if True:
    source = conf.read_text(encoding='utf-8')
    lines = [f'npc: npc/native_mods/arpg/{n}' for n in names]
    # arquivo que saiu do repositório (#1506, #1507): some do conf e da pasta, senão o NPC velho continuaria no mapa
    source = NL.join(l for l in source.split(NL) if not l.startswith('npc: npc/native_mods/arpg/') or l.strip() in lines)
    for old in target.glob('*.txt'):
        if old.name not in names:
            old.unlink()
    missing = [l for l in lines if l not in source]
    source = source.rstrip() + NL + (NL.join(missing) + NL if missing else '')
    if source != conf.read_text(encoding='utf-8'):
        conf.write_text(source, encoding='utf-8', newline=NL)

print(f'installed ARPG nativo (épico 50, #714): 12 itens, {len(ARPG_OPTIONS)} afixos como no mod, {len(names)} arquivo(s) de mapa')
