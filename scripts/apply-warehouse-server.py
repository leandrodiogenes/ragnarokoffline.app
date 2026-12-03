"""Embed Warehouse Manager's NPC in the server image under its original store namespace."""
from pathlib import Path
import shutil
import sys

root, server = map(Path, sys.argv[1:])
target = server / 'npc/native_mods/storage-manager/warehouse_check.txt'
target.parent.mkdir(parents=True, exist_ok=True)
shutil.copyfile(root / 'patches/WarehouseManagerNPC.txt', target)

conf = server / 'npc/scripts_custom.conf'
source = conf.read_text(encoding='utf-8')
line = 'npc: npc/native_mods/storage-manager/warehouse_check.txt'
if line not in source:
    conf.write_text(source.rstrip() + '\n' + line + '\n', encoding='utf-8', newline='\n')
print('installed Warehouse Manager NPC in server image')
