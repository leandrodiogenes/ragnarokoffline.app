"""Instala a janela do Observatório do Midgard (patches/ObservatorioWindow.*).
Aplicado depois de selo.py e hud_button_dock.py (usa as linhas deles como âncora).
Servidor: @obsui, em third-party/midgard (observatory.cpp)."""
from pathlib import Path
import shutil

from selo import add_after, add_before


def apply(root: Path, rb: Path):
    dst = rb / "src/UI/Components/ObservatorioWindow"
    dst.mkdir(parents=True, exist_ok=True)
    for suffix in ("js", "html", "css"):
        name = f"ObservatorioWindow.{suffix}"
        shutil.copyfile(root / "patches" / name, dst / name)

    shutil.copyfile(root / "patches/ObservatorioDiag.js", dst / "ObservatorioDiag.js")

    path = rb / "src/Engine/MapEngine.js"
    s = path.read_text(encoding="utf-8")
    s = add_after(s,
        "import SeloWindow, { seloWindowIcon } from 'UI/Components/SeloWindow/SeloWindow.js';",
        "\nimport ObservatorioWindow, { observatorioIcon } from 'UI/Components/ObservatorioWindow/ObservatorioWindow.js';",
        "UI/Components/ObservatorioWindow/ObservatorioWindow.js", path)
    s = add_after(s, "\t\t\tseloWindowIcon.prepare();",
                  "\n\t\t\tObservatorioWindow.prepare();\n\t\t\tobservatorioIcon.prepare();",
                  "ObservatorioWindow.prepare();", path)
    s = add_after(s, "\t\tseloWindowIcon.append();", "\n\t\tobservatorioIcon.append();", "observatorioIcon.append();", path)
    s = add_after(s, "HudButtonDock.register({ icon: WarehouseManagerIcon, label: 'Warehouse Manager · Kafra', rank: 9 });",
                  "\n\t\t\tHudButtonDock.register({ icon: observatorioIcon, label: 'Observatório', rank: 10 });",
                  "HudButtonDock.register({ icon: observatorioIcon", path)
    path.write_text(s, encoding="utf-8", newline="\n")

    path = rb / "src/Plugins/Ragnarok/ExtensionBridge.mjs"
    s = path.read_text(encoding="utf-8")
    s = add_before(s, "    // Any other set() is the client targeting for itself.",
                   "    component('ObservatorioWindow')?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));\n",
                   "component('ObservatorioWindow')?.setTransport", path)
    path.write_text(s, encoding="utf-8", newline="\n")

    path = rb / "src/UI/UIScale.js"
    s = path.read_text(encoding="utf-8")
    s = add_after(s, "\tSeloWindowIcon: TOP_RIGHT,", "\n\tObservatorioIcon: TOP_RIGHT,", "ObservatorioIcon: TOP_RIGHT", path)
    s = add_after(s, "\tSeloWindow: TOP_LEFT,", "\n\tObservatorioWindow: TOP_LEFT,", "ObservatorioWindow: TOP_LEFT", path)
    path.write_text(s, encoding="utf-8", newline="\n")
    print("installed Observatorio window and HUD icon")
