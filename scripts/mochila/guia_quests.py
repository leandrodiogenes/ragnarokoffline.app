"""Instala o Guia de Quests (patches/GuiaQuests*): janela, quadro na HUD e ícone.
Aplicado depois de compendio.py (usa as linhas dele como âncora). Servidor: @questui, em third-party/midgard (quest_guide.cpp)."""
from pathlib import Path
import shutil

from selo import add_after


def apply(root: Path, rb: Path):
    dst = rb / "src/UI/Components/GuiaQuestsWindow"
    dst.mkdir(parents=True, exist_ok=True)
    for name in ("GuiaQuestsWindow.js", "GuiaQuestsWindow.html", "GuiaQuestsWindow.css", "GuiaQuestsWidget.css", "GuiaQuestsDados.js"):
        shutil.copyfile(root / "patches" / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        "src/Engine/MapEngine.js": [
            ("import CompendioWindow, { compendioIcon } from 'UI/Components/CompendioWindow/CompendioWindow.js';",
             "\nimport GuiaQuestsWindow, { guiaQuestsIcon, guiaQuestsWidget } from 'UI/Components/GuiaQuestsWindow/GuiaQuestsWindow.js';",
             "UI/Components/GuiaQuestsWindow/GuiaQuestsWindow.js"),
            ("\t\t\tcompendioIcon.prepare();", "\n\t\t\tGuiaQuestsWindow.prepare();\n\t\t\tguiaQuestsWidget.prepare();\n\t\t\tguiaQuestsIcon.prepare();", "GuiaQuestsWindow.prepare();"),
            ("\t\tcompendioIcon.append();", "\n\t\tguiaQuestsWidget.append();\n\t\tguiaQuestsIcon.append();", "guiaQuestsIcon.append();"),
            ("HudButtonDock.register({ icon: compendioIcon, label: 'Compêndio', rank: 17 });",
             "\n\t\t\tHudButtonDock.register({ icon: guiaQuestsIcon, label: 'Guia de Quests', rank: 18 });",
             "HudButtonDock.register({ icon: guiaQuestsIcon"),
        ],
        "src/Plugins/Ragnarok/ExtensionBridge.mjs": [
            ("    component('CompendioWindow')" + request, "\n    component('GuiaQuestsWindow')" + request, "component('GuiaQuestsWindow')?.setTransport"),
            ("        if (command === 'bestiario') component('BestiarioWindow')?.serverEvent?.(text);",
             "\n        if (command === 'quests') component('GuiaQuestsWindow')?.serverEvent?.(text);", "command === 'quests'"),
        ],
        "src/UI/UIScale.js": [
            ("\tCompendioIcon: TOP_RIGHT,", "\n\tGuiaQuestsIcon: TOP_RIGHT,", "GuiaQuestsIcon: TOP_RIGHT"),
            ("\tCompendioWindow: TOP_LEFT,", "\n\tGuiaQuestsWindow: TOP_LEFT,\n\tGuiaQuestsWidget: TOP_LEFT,", "GuiaQuestsWindow: TOP_LEFT"),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding="utf-8")
        for anchor, block, marker in edits:
            s = add_after(s, anchor, block, marker, path)
        path.write_bytes(s.encode("utf-8"))
    print("installed Guia de Quests window, HUD board and icon")
