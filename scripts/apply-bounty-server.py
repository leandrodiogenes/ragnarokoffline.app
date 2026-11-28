"""Add the built-in Bounty Marker NPC and databases to a rAthena checkout."""
from pathlib import Path
import re
import shutil
import sys

root, server = map(Path, sys.argv[1:])
files = root / 'patches/bounty/server'
target_npc = server / 'npc/custom/bounty_ui.txt'
target_npc.parent.mkdir(parents=True, exist_ok=True)
shutil.copyfile(files / 'npc/bounty_ui.txt', target_npc)

conf = server / 'npc/scripts_custom.conf'
text = conf.read_text(encoding='utf-8')
line = 'npc: npc/custom/bounty_ui.txt'
if line not in text:
    conf.write_text(text.rstrip() + '\n' + line + '\n', encoding='utf-8', newline='\n')

addition = (files / 'db/item_db.yml').read_text(encoding='utf-8').split('Body:\n', 1)[1].rstrip()
for era in ('re', 'pre-re'):
    # db/import is mounted from the player's modbuild directory at runtime.
    # A built-in item must live in the image's base table, not import-tmpl.
    path = server / 'db' / era / 'item_db.yml'
    if not path.is_file():
        sys.exit(f'missing rAthena item table: {path}')
    text = path.read_text(encoding='utf-8')
    if re.search(r'^\s+AegisName: Bounty_Marker\s*$', text, re.M):
        continue
    if '\nFooter:' not in text:
        sys.exit(f'no Footer section in {path}')
    body = '\n' if re.search(r'^Body:\s*$', text, re.M) else '\nBody:\n'
    path.write_text(text.replace('\nFooter:', body + addition + '\nFooter:', 1), encoding='utf-8', newline='\n')

print('installed native Bounty Marker server content')
