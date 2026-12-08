"""Alvo do Auto Caça na HUD (patches/AlvoWidget.js, #116).
Depois de hud_button_dock.py e bestiario.py. Servidor: push_target em autocaca.cpp e bestiary_target em bestiary.cpp."""
import shutil

from selo import add_after


def apply(root, rb):
    dst = rb / "src/UI/Components/AlvoWidget"
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / "patches/AlvoWidget.js", dst / "AlvoWidget.js")
    for file, edits in {
        "src/Engine/MapEngine.js": [
            ("import BestiarioWindow, { bestiarioIcon } from 'UI/Components/BestiarioWindow/BestiarioWindow.js';",
             "\nimport AlvoWidget from 'UI/Components/AlvoWidget/AlvoWidget.js';", "UI/Components/AlvoWidget/AlvoWidget.js"),
            ("\t\t\tbestiarioIcon.prepare();", "\n\t\t\tAlvoWidget.prepare();", "AlvoWidget.prepare();"),
            ("\t\tbestiarioIcon.append();", "\n\t\tAlvoWidget.append();", "AlvoWidget.append();"),
        ],
        "src/Plugins/Ragnarok/ExtensionBridge.mjs": [
            ("        if (command === 'bestiario') component('BestiarioWindow')?.serverEvent?.(text);",
             "\n        if (command === 'alvo') component('AlvoWidget')?.serverEvent?.(text);", "command === 'alvo'"),
        ],
        "src/UI/UIScale.js": [("\tPvPTimer: TOP_CENTER,", "\n\tAlvoWidget: TOP_CENTER,", "AlvoWidget: TOP_CENTER")],
    }.items():
        path = rb / file
        s = path.read_text(encoding="utf-8")
        for anchor, block, marker in edits:
            s = add_after(s, anchor, block, marker, path)
        path.write_bytes(s.encode("utf-8"))
    print("installed AlvoWidget (alvo do Auto Caça na HUD)")
