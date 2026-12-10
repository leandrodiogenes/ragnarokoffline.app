"""Install the compiled Bounty window into the pinned roBrowser client."""
from pathlib import Path
import re
import shutil
import sys

root, rb = map(Path, sys.argv[1:])
dst = rb / 'src/UI/Components/BountyWindow'
dst.mkdir(parents=True, exist_ok=True)
for suffix in ('js', 'html', 'css'):
    shutil.copyfile(root / 'patches' / f'BountyWindow.{suffix}', dst / f'BountyWindow.{suffix}')

path = rb / 'src/Engine/MapEngine.js'
source = path.read_text(encoding='utf-8')
imp = "import BountyWindow, { bountyIcon } from 'UI/Components/BountyWindow/BountyWindow.js';"
source = re.sub(r"^import BountyWindow from 'UI/Components/BountyWindow/BountyWindow.js';\n", '', source, flags=re.M)
if imp not in source:
    anchor = "import CashShopIcon from 'UI/Components/CashShopIcon/CashShopIcon.js';"
    if source.count(anchor) != 1:
        sys.exit('Bounty window import anchor changed')
    source = source.replace(anchor, anchor + '\n' + imp, 1)
if 'BountyWindow.prepare();' not in source:
    anchor = 'CompanionPanel.prepare();'
    if source.count(anchor) != 1:
        sys.exit('Bounty window prepare anchor changed')
    source = source.replace(anchor, anchor + '\n\t\t\tBountyWindow.prepare();\n\t\t\tbountyIcon.prepare();', 1)
elif 'bountyIcon.prepare();' not in source:
    source = source.replace('BountyWindow.prepare();', 'BountyWindow.prepare();\n\t\t\tbountyIcon.prepare();', 1)
if 'bountyIcon.append();' not in source:
    anchor = 'Quest.append();'
    if source.count(anchor) != 1:
        sys.exit('Bounty icon append anchor changed')
    source = source.replace(anchor, anchor + '\n\t\tbountyIcon.append();', 1)
path.write_text(source, encoding='utf-8')

path = rb / 'src/DB/Items/ItemTable.js'
source = path.read_text(encoding='utf-8')
if "50071: { ClassNum: 0, identifiedDisplayName: 'Bounty Marker'" not in source:
    anchor = 'export default {\n'
    if source.count(anchor) != 1:
        sys.exit('ItemTable anchor changed')
    # The client keeps resource names as the CP949 bytes read as latin1 (as the GRF's
    # itemInfo reaches DBManager); Korean as UTF-8 points at a file that does not exist
    # and the icon is blank. So the name goes in as '\xNN' escapes.
    resource = ''.join('\\x%02x' % b for b in '돋보기'.encode('cp949'))
    native_item = ("\t50071: { ClassNum: 0, identifiedDisplayName: 'Bounty Marker', "
                   "unidentifiedDisplayName: 'Bounty Marker', "
                   f"identifiedResourceName: '{resource}', unidentifiedResourceName: '{resource}', "
                   "identifiedDescriptionName: ['Use to choose a monster drop for a guaranteed bounty.', "
                   "'Progress is saved on this character.'], slotCount: 0 },\n")
    source = source.replace(anchor, anchor + native_item, 1)
    path.write_text(source, encoding='utf-8')
print('installed compiled Bounty window')
