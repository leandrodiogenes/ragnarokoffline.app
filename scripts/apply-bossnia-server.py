"""Instala o NPC fino da Bossnia nativa na camada de dados do servidor."""
from pathlib import Path
import sys

root, server = map(Path, sys.argv[1:])
target = server / 'npc/native_mods/bossnia/bossnia.txt'
target.parent.mkdir(parents=True, exist_ok=True)
target.write_bytes((root / 'patches/bossnia/server/npc/bossnia.txt').read_bytes().replace(b'\r\n', b'\n'))
conf = server / 'npc/scripts_custom.conf'
if conf.is_file():
    source = conf.read_text(encoding='utf-8')
    line = 'npc: npc/native_mods/bossnia/bossnia.txt'
    if line not in source:
        conf.write_text(source.rstrip() + '\n' + line + '\n', encoding='utf-8', newline='\n')
print('installed Bossnia server entry')
