"""Instala a Central de Reciclagem do Midgard (patches/ReciclagemWindow.*).
Aplicado depois de observatorio.py (usa as linhas dele como âncora).
Servidor: @recui, em third-party/midgard (recycling.cpp)."""
from pathlib import Path
import shutil

from selo import add_after


def apply(root: Path, rb: Path):
    dst = rb / "src/UI/Components/ReciclagemWindow"
    dst.mkdir(parents=True, exist_ok=True)
    for suffix in ("js", "html", "css"):
        name = f"ReciclagemWindow.{suffix}"
        shutil.copyfile(root / "patches" / name, dst / name)

    path = rb / "src/Engine/MapEngine.js"
    s = path.read_text(encoding="utf-8")
    for anchor, block, marker in [
        ("import ObservatorioWindow, { observatorioIcon } from 'UI/Components/ObservatorioWindow/ObservatorioWindow.js';",
         "\nimport ReciclagemWindow, { reciclagemIcon } from 'UI/Components/ReciclagemWindow/ReciclagemWindow.js';",
         "UI/Components/ReciclagemWindow/ReciclagemWindow.js"),
        ("\t\t\tobservatorioIcon.prepare();", "\n\t\t\tReciclagemWindow.prepare();\n\t\t\treciclagemIcon.prepare();",
         "ReciclagemWindow.prepare();"),
        ("\t\tobservatorioIcon.append();", "\n\t\treciclagemIcon.append();", "reciclagemIcon.append();"),
        ("HudButtonDock.register({ icon: observatorioIcon, label: 'Observatório', rank: 10 });",
         "\n\t\t\tHudButtonDock.register({ icon: reciclagemIcon, label: 'Central de Reciclagem', rank: 11 });",
         "HudButtonDock.register({ icon: reciclagemIcon"),
    ]:
        s = add_after(s, anchor, block, marker, path)
    path.write_text(s, encoding="utf-8", newline="\n")

    path = rb / "src/Plugins/Ragnarok/ExtensionBridge.mjs"
    s = path.read_text(encoding="utf-8")
    s = add_after(s, "    component('ObservatorioWindow')?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));",
                  "\n    component('ReciclagemWindow')?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));",
                  "component('ReciclagemWindow')?.setTransport", path)
    path.write_text(s, encoding="utf-8", newline="\n")

    path = rb / "src/UI/UIScale.js"
    s = path.read_text(encoding="utf-8")
    s = add_after(s, "\tObservatorioIcon: TOP_RIGHT,", "\n\tReciclagemIcon: TOP_RIGHT,", "ReciclagemIcon: TOP_RIGHT", path)
    s = add_after(s, "\tObservatorioWindow: TOP_LEFT,", "\n\tReciclagemWindow: TOP_LEFT,", "ReciclagemWindow: TOP_LEFT", path)
    path.write_text(s, encoding="utf-8", newline="\n")
    print("installed Reciclagem window and HUD icon")
