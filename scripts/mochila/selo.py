"""Instala a janela do Selo de Indestrutibilidade (patches/SeloWindow.*).
Aplicado depois de affix_workshop.py (usa as linhas dela como âncora).
Servidor: mod selo-indestrutivel (state/mods e patches/selo-indestrutivel/server)."""
from pathlib import Path
import shutil
import sys


def add_after(source, anchor, addition, guard, path):
    if guard in source:
        return source
    if source.count(anchor) != 1:
        sys.exit(f"selo: anchor not unique in {path}: {anchor!r}")
    return source.replace(anchor, anchor + addition, 1)


def add_before(source, anchor, addition, guard, path):
    if guard in source:
        return source
    if source.count(anchor) != 1:
        sys.exit(f"selo: anchor not unique in {path}: {anchor!r}")
    return source.replace(anchor, addition + anchor, 1)


def apply(root: Path, rb: Path):
    dst = rb / "src/UI/Components/SeloWindow"
    dst.mkdir(parents=True, exist_ok=True)
    for suffix in ("js", "html", "css"):
        name = f"SeloWindow.{suffix}"
        shutil.copyfile(root / "patches" / name, dst / name)

    path = rb / "src/Engine/MapEngine.js"
    s = path.read_text(encoding="utf-8")
    s = add_after(s,
        "import AffixWorkshop, { affixWorkshopIcon } from 'UI/Components/AffixWorkshop/AffixWorkshop.js';",
        "\nimport SeloWindow, { seloWindowIcon } from 'UI/Components/SeloWindow/SeloWindow.js';",
        "UI/Components/SeloWindow/SeloWindow.js", path)
    s = add_after(s, "\t\t\taffixWorkshopIcon.prepare();",
                  "\n\t\t\tSeloWindow.prepare();\n\t\t\tseloWindowIcon.prepare();",
                  "SeloWindow.prepare();", path)
    s = add_after(s, "\t\taffixWorkshopIcon.append();",
                  "\n\t\tseloWindowIcon.append();",
                  "seloWindowIcon.append();", path)
    path.write_text(s, encoding="utf-8")

    path = rb / "src/Plugins/Ragnarok/ExtensionBridge.mjs"
    s = path.read_text(encoding="utf-8")
    s = add_before(s, "        Runtime.serverEvent(command, text);",
                   "        if (command === 'selo') component('SeloWindow')?.serverEvent?.(text);\n",
                   "component('SeloWindow')?.serverEvent", path)
    s = add_before(s, "    // Any other set() is the client targeting for itself.",
                   "    component('SeloWindow')?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));\n",
                   "component('SeloWindow')?.setTransport", path)
    path.write_text(s, encoding="utf-8")

    path = rb / "src/UI/UIScale.js"
    s = path.read_text(encoding="utf-8")
    s = add_after(s, "\tCashShopIcon: TOP_RIGHT,", "\n\tSeloWindowIcon: TOP_RIGHT,", "SeloWindowIcon: TOP_RIGHT", path)
    s = add_after(s, "\tItemInfo: TOP_LEFT,", "\n\tSeloWindow: TOP_LEFT,", "SeloWindow: TOP_LEFT", path)
    path.write_text(s, encoding="utf-8")

    # O selo é um item-carta: sem isto o nome da peça ganharia o prefixo dele
    # ("undefined Espada"). O tooltip mostra "⛨ Indestrutível" à parte.
    # o nome do item com cartas mora no DB/Items/ItemDatabase.js desde o merge do upstream de 2026-12
    path = rb / "src/DB/Items/ItemDatabase.js"
    s = path.read_text(encoding="utf-8")
    s = add_after(s, "const card = item.slot['card' + i];",
                  "\n\t\t\t\t\t\tif (card >= 59901 && card <= 59906) continue; // selo-indestrutivel",
                  "// selo-indestrutivel", path)
    path.write_text(s, encoding="utf-8")
    print("installed Selo de Indestrutibilidade window and HUD icon")
