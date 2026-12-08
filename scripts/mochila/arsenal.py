"""Instala o Arsenal do Midgard (patches/ArsenalWindow.*).
Aplicado depois de legado.py (usa as linhas dele como âncora). Servidor: @arsui, em third-party/midgard (arsenal.cpp)."""
from pathlib import Path
import shutil

from selo import add_after


def apply(root: Path, rb: Path):
    dst = rb / "src/UI/Components/ArsenalWindow"
    dst.mkdir(parents=True, exist_ok=True)
    for name in ("ArsenalWindow.js", "ArsenalWindow.html", "ArsenalWindow.css"):
        shutil.copyfile(root / "patches" / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        "src/Engine/MapEngine.js": [
            ("import LegadoWindow, { legadoIcon } from 'UI/Components/LegadoWindow/LegadoWindow.js';",
             "\nimport ArsenalWindow, { arsenalIcon } from 'UI/Components/ArsenalWindow/ArsenalWindow.js';",
             "UI/Components/ArsenalWindow/ArsenalWindow.js"),
            ("\t\t\tlegadoIcon.prepare();", "\n\t\t\tArsenalWindow.prepare();\n\t\t\tarsenalIcon.prepare();", "ArsenalWindow.prepare();"),
            ("\t\tlegadoIcon.append();", "\n\t\tarsenalIcon.append();", "arsenalIcon.append();"),
            ("HudButtonDock.register({ icon: legadoIcon, label: 'Legado de classes', rank: 15 });",
             "\n\t\t\tHudButtonDock.register({ icon: arsenalIcon, label: 'Arsenal', rank: 16 });",
             "HudButtonDock.register({ icon: arsenalIcon"),
        ],
        "src/Plugins/Ragnarok/ExtensionBridge.mjs": [
            ("    component('LegadoWindow')" + request, "\n    component('ArsenalWindow')" + request, "component('ArsenalWindow')?.setTransport"),
            ("        if (command === 'botui') component('BotWindow')?.serverEvent?.(text);",
             "\n        if (command === 'arsenal') component('ArsenalWindow')?.serverEvent?.(text);", "command === 'arsenal'"),
        ],
        "src/UI/UIScale.js": [
            ("\tLegadoIcon: TOP_RIGHT,", "\n\tArsenalIcon: TOP_RIGHT,", "ArsenalIcon: TOP_RIGHT"),
            ("\tLegadoWindow: TOP_LEFT,", "\n\tArsenalWindow: TOP_LEFT,", "ArsenalWindow: TOP_LEFT"),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding="utf-8")
        for anchor, block, marker in edits:
            s = add_after(s, anchor, block, marker, path)
        path.write_bytes(s.encode("utf-8"))
    print("installed Arsenal window and HUD icon")
