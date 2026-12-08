"""Instala o Compêndio do Midgard (patches/CompendioWindow.*).
Aplicado depois de arsenal.py (usa as linhas dele como âncora). Servidor: @compui, em third-party/midgard (compendium.cpp)."""
from pathlib import Path
import shutil

from selo import add_after


def apply(root: Path, rb: Path):
    dst = rb / "src/UI/Components/CompendioWindow"
    dst.mkdir(parents=True, exist_ok=True)
    for name in ("CompendioWindow.js", "CompendioWindow.html", "CompendioWindow.css"):
        shutil.copyfile(root / "patches" / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        "src/Engine/MapEngine.js": [
            ("import ArsenalWindow, { arsenalIcon } from 'UI/Components/ArsenalWindow/ArsenalWindow.js';",
             "\nimport CompendioWindow, { compendioIcon } from 'UI/Components/CompendioWindow/CompendioWindow.js';",
             "UI/Components/CompendioWindow/CompendioWindow.js"),
            ("\t\t\tarsenalIcon.prepare();", "\n\t\t\tCompendioWindow.prepare();\n\t\t\tcompendioIcon.prepare();", "CompendioWindow.prepare();"),
            ("\t\tarsenalIcon.append();", "\n\t\tcompendioIcon.append();", "compendioIcon.append();"),
            ("HudButtonDock.register({ icon: arsenalIcon, label: 'Arsenal', rank: 16 });",
             "\n\t\t\tHudButtonDock.register({ icon: compendioIcon, label: 'Compêndio', rank: 17 });",
             "HudButtonDock.register({ icon: compendioIcon"),
        ],
        "src/Plugins/Ragnarok/ExtensionBridge.mjs": [
            ("    component('ArsenalWindow')" + request, "\n    component('CompendioWindow')" + request, "component('CompendioWindow')?.setTransport"),
        ],
        "src/UI/UIScale.js": [
            ("\tArsenalIcon: TOP_RIGHT,", "\n\tCompendioIcon: TOP_RIGHT,", "CompendioIcon: TOP_RIGHT"),
            ("\tArsenalWindow: TOP_LEFT,", "\n\tCompendioWindow: TOP_LEFT,", "CompendioWindow: TOP_LEFT"),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding="utf-8")
        for anchor, block, marker in edits:
            s = add_after(s, anchor, block, marker, path)
        path.write_bytes(s.encode("utf-8"))
    print("installed Compendio window and HUD icon")
