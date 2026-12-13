"""Instala o NPC fino do Campo de Treino (épico 35) na camada de dados do servidor."""
from pathlib import Path
import sys

root, server = map(Path, sys.argv[1:])
target = server / 'npc/native_mods/treino/treino.txt'
target.parent.mkdir(parents=True, exist_ok=True)
target.write_bytes((root / 'patches/treino/server/npc/treino.txt').read_bytes().replace(b'\r\n', b'\n'))
conf = server / 'npc/scripts_custom.conf'
if conf.is_file():
    source = conf.read_text(encoding='utf-8')
    line = 'npc: npc/native_mods/treino/treino.txt'
    if line not in source:
        conf.write_text(source.rstrip() + '\n' + line + '\n', encoding='utf-8', newline='\n')
print('installed Campo de Treino server entry')
