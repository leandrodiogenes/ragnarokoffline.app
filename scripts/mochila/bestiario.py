"""Instala o Bestiário do Midgard (patches/BestiarioWindow.*, BestiarioConta.js).
Aplicado depois de forja.py (usa as linhas dele como âncora). Servidor: @bestui, em third-party/midgard (bestiary.cpp)."""
from pathlib import Path
import shutil

from selo import add_after


def apply(root: Path, rb: Path):
    dst = rb / "src/UI/Components/BestiarioWindow"
    dst.mkdir(parents=True, exist_ok=True)
    for name in ("BestiarioWindow.js", "BestiarioWindow.html", "BestiarioWindow.css", "BestiarioConta.js", "MobSprite.js"):
        shutil.copyfile(root / "patches" / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        "src/Engine/MapEngine.js": [
            ("import ForjaWindow, { forjaIcon } from 'UI/Components/ForjaWindow/ForjaWindow.js';",
             "\nimport BestiarioWindow, { bestiarioIcon } from 'UI/Components/BestiarioWindow/BestiarioWindow.js';",
             "UI/Components/BestiarioWindow/BestiarioWindow.js"),
            ("\t\t\tforjaIcon.prepare();", "\n\t\t\tBestiarioWindow.prepare();\n\t\t\tbestiarioIcon.prepare();", "BestiarioWindow.prepare();"),
            ("\t\tforjaIcon.append();", "\n\t\tbestiarioIcon.append();", "bestiarioIcon.append();"),
            ("HudButtonDock.register({ icon: forjaIcon, label: 'Forja', rank: 13 });",
             "\n\t\t\tHudButtonDock.register({ icon: bestiarioIcon, label: 'Bestiário', rank: 14 });",
             "HudButtonDock.register({ icon: bestiarioIcon"),
        ],
        "src/Plugins/Ragnarok/ExtensionBridge.mjs": [
            ("    component('ForjaWindow')" + request, "\n    component('BestiarioWindow')" + request, "component('BestiarioWindow')?.setTransport"),
            ("        if (command === 'botui') component('BotWindow')?.serverEvent?.(text);",
             "\n        if (command === 'bestiario') component('BestiarioWindow')?.serverEvent?.(text);", "command === 'bestiario'"),
        ],
        "src/UI/UIScale.js": [
            ("\tForjaIcon: TOP_RIGHT,", "\n\tBestiarioIcon: TOP_RIGHT,", "BestiarioIcon: TOP_RIGHT"),
            ("\tForjaWindow: TOP_LEFT,", "\n\tBestiarioWindow: TOP_LEFT,", "BestiarioWindow: TOP_LEFT"),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding="utf-8")
        for anchor, block, marker in edits:
            s = add_after(s, anchor, block, marker, path)
        path.write_bytes(s.encode("utf-8"))
    print("installed Bestiario window and HUD icon")
