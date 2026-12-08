"""Instala o Legado do Midgard (patches/LegadoWindow.*).
Aplicado depois de bestiario.py (usa as linhas dele como âncora). Servidor: @legui, em third-party/midgard (legacy.cpp)."""
from pathlib import Path
import shutil

from selo import add_after


def apply(root: Path, rb: Path):
    dst = rb / "src/UI/Components/LegadoWindow"
    dst.mkdir(parents=True, exist_ok=True)
    for name in ("LegadoWindow.js", "LegadoWindow.html", "LegadoWindow.css", "CharSprite.js", "LegadoTabuleiro.js", "LegadoPoderes.js"):
        shutil.copyfile(root / "patches" / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        "src/Engine/MapEngine.js": [
            ("import BestiarioWindow, { bestiarioIcon } from 'UI/Components/BestiarioWindow/BestiarioWindow.js';",
             "\nimport LegadoWindow, { legadoIcon } from 'UI/Components/LegadoWindow/LegadoWindow.js';",
             "UI/Components/LegadoWindow/LegadoWindow.js"),
            ("\t\t\tbestiarioIcon.prepare();", "\n\t\t\tLegadoWindow.prepare();\n\t\t\tlegadoIcon.prepare();", "LegadoWindow.prepare();"),
            ("\t\tbestiarioIcon.append();", "\n\t\tlegadoIcon.append();", "legadoIcon.append();"),
            ("HudButtonDock.register({ icon: bestiarioIcon, label: 'Bestiário', rank: 14 });",
             "\n\t\t\tHudButtonDock.register({ icon: legadoIcon, label: 'Legado de classes', rank: 15 });",
             "HudButtonDock.register({ icon: legadoIcon"),
        ],
        "src/Plugins/Ragnarok/ExtensionBridge.mjs": [
            ("    component('BestiarioWindow')" + request, "\n    component('LegadoWindow')" + request, "component('LegadoWindow')?.setTransport"),
            ("        if (command === 'botui') component('BotWindow')?.serverEvent?.(text);",
             "\n        if (command === 'legado') component('LegadoWindow')?.serverEvent?.(text);", "command === 'legado'"),
        ],
        "src/UI/UIScale.js": [
            ("\tBestiarioIcon: TOP_RIGHT,", "\n\tLegadoIcon: TOP_RIGHT,", "LegadoIcon: TOP_RIGHT"),
            ("\tBestiarioWindow: TOP_LEFT,", "\n\tLegadoWindow: TOP_LEFT,", "LegadoWindow: TOP_LEFT"),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding="utf-8")
        for anchor, block, marker in edits:
            s = add_after(s, anchor, block, marker, path)
        path.write_bytes(s.encode("utf-8"))
    print("installed Legado window and HUD icon")
