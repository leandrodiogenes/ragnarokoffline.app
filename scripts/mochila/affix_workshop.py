"""Instala a Oficina de Afixos no roBrowser. Aplicado após cacadas.py."""
from pathlib import Path
import shutil
import sys


def add_after(source, anchor, addition, guard, path):
    if guard in source:
        return source
    if source.count(anchor) != 1:
        sys.exit(f"affix-workshop: anchor not unique in {path}: {anchor!r}")
    return source.replace(anchor, anchor + addition, 1)


def add_before(source, anchor, addition, guard, path):
    if guard in source:
        return source
    if source.count(anchor) != 1:
        sys.exit(f"affix-workshop: anchor not unique in {path}: {anchor!r}")
    return source.replace(anchor, addition + anchor, 1)


def apply(root: Path, rb: Path):
    dst = rb / "src/UI/Components/AffixWorkshop"
    dst.mkdir(parents=True, exist_ok=True)
    for suffix in ("js", "html", "css"):
        name = f"AffixWorkshop.{suffix}"
        shutil.copyfile(root / "patches" / name, dst / name)
    shutil.copyfile(root / "patches/AffixMetadata.json", dst / "AffixMetadata.json")

    path = rb / "src/Engine/MapEngine.js"
    s = path.read_text(encoding="utf-8")
    s = add_after(s,
        "import CashShopIcon from 'UI/Components/CashShopIcon/CashShopIcon.js';",
        "\nimport AffixWorkshop, { affixWorkshopIcon } from 'UI/Components/AffixWorkshop/AffixWorkshop.js';",
        "UI/Components/AffixWorkshop/AffixWorkshop.js", path)
    s = add_after(s, "\t\t\tCacadasWindow.prepare();",
                  "\n\t\t\tAffixWorkshop.prepare();\n\t\t\taffixWorkshopIcon.prepare();",
                  "AffixWorkshop.prepare();", path)
    s = add_after(s, "\t\tcacadasIcon.append();",
                  "\n\t\taffixWorkshopIcon.append();",
                  "affixWorkshopIcon.append();", path)
    path.write_text(s, encoding="utf-8")

    path = rb / "src/Plugins/Ragnarok/ExtensionBridge.mjs"
    s = path.read_text(encoding="utf-8")
    s = add_before(s, "        Runtime.serverEvent(command, text);",
                   "        if (command === 'affixworkshop') component('AffixWorkshop')?.serverEvent?.(text);\n",
                   "component('AffixWorkshop')?.serverEvent", path)
    s = add_before(s, "    // Any other set() is the client targeting for itself.",
                   "    component('AffixWorkshop')?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));\n",
                   "component('AffixWorkshop')?.setTransport", path)
    path.write_text(s, encoding="utf-8")

    path = rb / "src/UI/UIScale.js"
    s = path.read_text(encoding="utf-8")
    s = add_after(s, "\tCashShopIcon: TOP_RIGHT,",
                  "\n\tAffixWorkshopIcon: TOP_RIGHT,",
                  "AffixWorkshopIcon: TOP_RIGHT", path)
    s = add_after(s, "\tItemInfo: TOP_LEFT,",
                  "\n\tAffixWorkshop: TOP_LEFT,",
                  "AffixWorkshop: TOP_LEFT", path)
    path.write_text(s, encoding="utf-8")
    print("installed Affix Workshop window and HUD icon")
