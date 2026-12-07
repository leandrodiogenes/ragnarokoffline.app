"""Instala a Forja do Midgard (patches/ForjaWindow.*).
Aplicado depois de cartas.py (usa as linhas dele como âncora e o getWorn do Equipamento).
Servidor: @forgeui, em third-party/midgard (forge.cpp)."""
from pathlib import Path
import shutil

from selo import add_after


def apply(root: Path, rb: Path):
    dst = rb / "src/UI/Components/ForjaWindow"
    dst.mkdir(parents=True, exist_ok=True)
    for suffix in ("js", "html", "css"):
        name = f"ForjaWindow.{suffix}"
        shutil.copyfile(root / "patches" / name, dst / name)
    for name in ("ForjaFontes.js", "ForjaConta.js"):
        shutil.copyfile(root / "patches" / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        "src/Engine/MapEngine.js": [
            ("import CartasWindow, { cartasIcon } from 'UI/Components/CartasWindow/CartasWindow.js';",
             """
import ForjaWindow, { forjaIcon } from 'UI/Components/ForjaWindow/ForjaWindow.js';""",
             "UI/Components/ForjaWindow/ForjaWindow.js"),
            ("			cartasIcon.prepare();", """
			ForjaWindow.prepare();
			forjaIcon.prepare();""", "ForjaWindow.prepare();"),
            ("		cartasIcon.append();", """
		forjaIcon.append();""", "forjaIcon.append();"),
            ("HudButtonDock.register({ icon: cartasIcon, label: 'Oficina de Cartas', rank: 12 });", """
			HudButtonDock.register({ icon: forjaIcon, label: 'Forja', rank: 13 });""", "HudButtonDock.register({ icon: forjaIcon"),
        ],
        "src/Plugins/Ragnarok/ExtensionBridge.mjs": [
            ("    component('CartasWindow')" + request, """
    component('ForjaWindow')""" + request, "component('ForjaWindow')?.setTransport"),
        ],
        "src/UI/UIScale.js": [
            ("	CartasIcon: TOP_RIGHT,", """
	ForjaIcon: TOP_RIGHT,""", "ForjaIcon: TOP_RIGHT"),
            ("	CartasWindow: TOP_LEFT,", """
	ForjaWindow: TOP_LEFT,""", "ForjaWindow: TOP_LEFT"),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding="utf-8")
        for anchor, block, marker in edits:
            s = add_after(s, anchor, block, marker, path)
        path.write_bytes(s.encode("utf-8"))
    print("installed Forja window and HUD icon")
