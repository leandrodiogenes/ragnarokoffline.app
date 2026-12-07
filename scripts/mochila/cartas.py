"""Instala a Oficina de Cartas do Midgard (patches/CartasWindow.*).
Aplicado depois de reciclagem.py (usa as linhas dele como âncora).
Servidor: @cardui, em third-party/midgard (cards.cpp)."""
from pathlib import Path
import shutil

from selo import add_after, add_before


def apply(root: Path, rb: Path):
    dst = rb / "src/UI/Components/CartasWindow"
    dst.mkdir(parents=True, exist_ok=True)
    for suffix in ("js", "html", "css"):
        name = f"CartasWindow.{suffix}"
        shutil.copyfile(root / "patches" / name, dst / name)

    path = rb / "src/Engine/MapEngine.js"
    s = path.read_text(encoding="utf-8")
    for anchor, block, marker in [
        ("import ReciclagemWindow, { reciclagemIcon } from 'UI/Components/ReciclagemWindow/ReciclagemWindow.js';",
         "\nimport CartasWindow, { cartasIcon } from 'UI/Components/CartasWindow/CartasWindow.js';",
         "UI/Components/CartasWindow/CartasWindow.js"),
        ("\t\t\treciclagemIcon.prepare();", "\n\t\t\tCartasWindow.prepare();\n\t\t\tcartasIcon.prepare();",
         "CartasWindow.prepare();"),
        ("\t\treciclagemIcon.append();", "\n\t\tcartasIcon.append();", "cartasIcon.append();"),
        ("HudButtonDock.register({ icon: reciclagemIcon, label: 'Central de Reciclagem', rank: 11 });",
         "\n\t\t\tHudButtonDock.register({ icon: cartasIcon, label: 'Oficina de Cartas', rank: 12 });",
         "HudButtonDock.register({ icon: cartasIcon"),
    ]:
        s = add_after(s, anchor, block, marker, path)
    path.write_text(s, encoding="utf-8", newline="\n")

    path = rb / "src/UI/Components/Equipment/EquipmentCommon.js"
    s = path.read_text(encoding="utf-8")
    s = add_before(s, "\tComponent.getNumber = function () {",
                   "\t// cartas: item vestido pelo índice\n\tComponent.getWorn = index => _list[index] || null;\n\n",
                   "Component.getWorn = ", path)
    path.write_text(s, encoding="utf-8", newline="\n")

    path = rb / "src/Plugins/Ragnarok/ExtensionBridge.mjs"
    s = path.read_text(encoding="utf-8")
    s = add_after(s, "    component('ReciclagemWindow')?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));",
                  "\n    component('CartasWindow')?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));",
                  "component('CartasWindow')?.setTransport", path)
    path.write_text(s, encoding="utf-8", newline="\n")

    path = rb / "src/UI/UIScale.js"
    s = path.read_text(encoding="utf-8")
    s = add_after(s, "\tReciclagemIcon: TOP_RIGHT,", "\n\tCartasIcon: TOP_RIGHT,", "CartasIcon: TOP_RIGHT", path)
    s = add_after(s, "\tReciclagemWindow: TOP_LEFT,", "\n\tCartasWindow: TOP_LEFT,", "CartasWindow: TOP_LEFT", path)
    path.write_text(s, encoding="utf-8", newline="\n")
    print("installed Cartas window and HUD icon")
