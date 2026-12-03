"""Install the compiled Warehouse Manager window and its in-game shortcut."""
from pathlib import Path
import shutil
import sys

root, rb = map(Path, sys.argv[1:])
dst = rb / 'src/UI/Components/WarehouseManager'
dst.mkdir(parents=True, exist_ok=True)
for name in ('WarehouseManager.js', 'WarehouseManagerContent.js'):
    shutil.copyfile(root / 'patches' / name, dst / name)


def add(path, anchor, value, marker):
    source = path.read_text(encoding='utf-8')
    if marker not in source:
        if source.count(anchor) != 1:
            raise SystemExit(f'{path}: anchor changed: {anchor}')
        path.write_text(source.replace(anchor, anchor + value, 1), encoding='utf-8')


add(rb / 'src/Engine/MapEngine.js',
    "import CashShopIcon from 'UI/Components/CashShopIcon/CashShopIcon.js';",
    "\nimport WarehouseManager, { WarehouseManagerIcon } from 'UI/Components/WarehouseManager/WarehouseManager.js';",
    'WarehouseManagerIcon } from')
add(rb / 'src/Engine/MapEngine.js', 'CompanionPanel.prepare();',
    '\n\t\t\tWarehouseManager.prepare();\n\t\t\tWarehouseManagerIcon.prepare();',
    'WarehouseManagerIcon.prepare();')
add(rb / 'src/Engine/MapEngine.js', 'Quest.append();',
    '\n\t\tWarehouseManagerIcon.append();', 'WarehouseManagerIcon.append();')
add(rb / 'src/UI/UIScale.js', '\tCashShopIcon: TOP_RIGHT,',
    '\n\tWarehouseManagerIcon: TOP_RIGHT,', 'WarehouseManagerIcon: TOP_RIGHT')
add(rb / 'src/UI/UIScale.js', '\tItemInfo: TOP_LEFT,',
    '\n\tWarehouseManager: TOP_LEFT,', 'WarehouseManager: TOP_LEFT')
bridge = rb / 'src/Plugins/Ragnarok/ExtensionBridge.mjs'
source = bridge.read_text(encoding='utf-8')
line = "    component('WarehouseManager')?.setTransport?.((name, text, timeout) => Windows.request(name, text, timeout, serverCommand));\n"
if "component('WarehouseManager')?.setTransport" not in source:
    anchor = "    // Any other set() is the client targeting for itself."
    if source.count(anchor) != 1:
        raise SystemExit('ExtensionBridge transport anchor changed')
    bridge.write_text(source.replace(anchor, line + anchor, 1), encoding='utf-8')
print('installed compiled Warehouse Manager window')
