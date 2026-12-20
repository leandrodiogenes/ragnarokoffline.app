"""Instala o Bestiário do Midgard (patches/BestiarioWindow.*, BestiarioConta.js).
Aplicado depois de forja.py (usa as linhas dele como âncora). Servidor: @bestui, em third-party/midgard (bestiary.cpp)."""
from pathlib import Path
import shutil
import sys

from selo import add_after


def apply(root: Path, rb: Path):
    dst = rb / "src/UI/Components/BestiarioWindow"
    dst.mkdir(parents=True, exist_ok=True)
    for name in ("BestiarioWindow.js", "BestiarioWindow.html", "BestiarioWindow.css", "BestiarioConta.js", "MvpLugares.js", "MobSprite.js"):
        shutil.copyfile(root / "patches" / name, dst / name)
    viewer = rb / "src/UI/Components/SpriteViewer"   # também usado pelo Legado
    viewer.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / "patches/SpriteViewer.js", viewer / "SpriteViewer.js")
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
    # Selo do rank no nome do monstro (patches/MobRank.js).
    shutil.copyfile(root / "patches/MobRank.js", rb / "src/Renderer/Entity/MobRank.js")
    for name, marker, edits in [
        ("EntityDisplay.js", "MobRank.js", [
            ("import Session from 'Engine/SessionStorage.js';\n",
             "import Session from 'Engine/SessionStorage.js';\nimport { badgeWidth, drawBadge, rankOfEntity } from 'Renderer/Entity/MobRank.js';\n"),
            ("\t\tconst start_x =\n", "\t\tlet start_x =\n"),
            ("\t\tconst paddingTop = 5 * dpr;\n",
             "\t\tconst paddingTop = 5 * dpr;\n\t\t// Bestiário: selo do rank antes do nome\n\t\tconst rank = style === this.STYLE.MOB ? rankOfEntity(this.owner) : -1;\n"
             "\t\tconst badgeX = start_x;\n\t\tif (rank >= 0) start_x += badgeWidth(dpr);\n"),
            ("\t\t// TODO: complete the color list in the Entity display\n",
             "\t\tif (rank >= 0) drawBadge(ctx, rank, badgeX, paddingTop, dpr);\n\n\t\t// TODO: complete the color list in the Entity display\n"),
            ("\tthis.display = new Display();\n", "\tthis.display = new Display();\n\tthis.display.owner = this;\n"),
        ]),
        ("EntityRender.js", "MobRank.js", [
            ("import GR2ModelRenderer from 'Renderer/GR2/GR2ModelRenderer.js';\n",
             "import GR2ModelRenderer from 'Renderer/GR2/GR2ModelRenderer.js';\nimport { nameAlways } from 'Renderer/Entity/MobRank.js';\n"),
            # o bloco ganhou as medições do PerfProbe no merge do upstream de 2026-12
            ("\t\tif (entity.display.display) {\n\t\t\tif (perfOn) {\n\t\t\t\tt0 = performance.now();\n\t\t\t}\n\t\t\tentity.display.render(_matrix);\n",
             "\t\tif (entity.display.display || nameAlways(entity)) {\n\t\t\tif (perfOn) {\n\t\t\t\tt0 = performance.now();\n\t\t\t}\n\t\t\tentity.display.render(_matrix);\n"),
            ("\t\t\t\tPerfProbe.inc(PerfProbe.COUNTER.GUI_DISPLAYS);\n\t\t\t}\n\t\t}\n",
             "\t\t\t\tPerfProbe.inc(PerfProbe.COUNTER.GUI_DISPLAYS);\n\t\t\t}\n\t\t} else if (entity.display._canvas?.isConnected) {\n"
             "\t\t\tentity.display._canvas.remove(); // Bestiário: nome que era sempre visível\n\t\t}\n"),
        ]),
    ]:
        path = rb / "src/Renderer/Entity" / name
        s = path.read_text(encoding="utf-8")
        if marker not in s:
            for old, new in edits:
                if s.count(old) != 1:
                    sys.exit(f"bestiario: âncora não encontrada ou repetida em {name}: {old!r}")
                s = s.replace(old, new, 1)
            path.write_bytes(s.encode("utf-8"))
    print("installed Bestiario window and HUD icon")
