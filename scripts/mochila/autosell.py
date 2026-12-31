"""Auto Sell e Auto Store no source: as janelas AutoSellWindow e AutoStoreWindow + os dois botões
fixos da HUD (segunda fila, embaixo do Auto Caça e do Selo). O servidor é o C++ do map-server
(@autosell / @autostore em third-party/autocaca/.../autoitens.cpp); os mods antigos auto-sell e
auto-store não são mais usados (nem o botão deles no menu Esc).

  1. copia patches/AutoSellWindow.{js,html,css}, AutoStorePane.js, AutoStoreWindow.{js,html} e
     HudIcon.js para src/UI/Components/AutoSellWindow/; o AutoStoreWindow.css final é o
     AutoSellWindow.css (com #AutoStoreWindow) + patches/AutoStoreWindow.css;
  2. MapEngine.js: importa, faz prepare() das janelas e dos ícones e append() dos ícones a cada mapa;
  3. UIScale.js: janelas TOP_LEFT, ícones TOP_RIGHT (acompanham a escala da HUD);
  4. ExtensionBridge.mjs: entrega a ponte de pedidos (@autosell/@autostore -> @@reply).
Doc: ro-source/AUTOITENS-PROJECT.md. Idempotente; falha alto se uma âncora mudar.
"""
import shutil
import sys


def _insert(source, anchor, text, guard, where, before=False):
    if guard in source:
        return source
    if source.count(anchor) != 1:
        sys.exit(f"autosell: anchor not unique in {where}: {anchor!r}")
    return source.replace(anchor, (text + anchor) if before else (anchor + text), 1)


def apply(root, rb):
    dst = rb / "src/UI/Components/AutoSellWindow"
    dst.mkdir(parents=True, exist_ok=True)
    for name in ("AutoSellWindow.js", "AutoSellWindow.html", "AutoSellWindow.css", "AutoStorePane.js",
                 "AutoStoreWindow.js", "AutoStoreWindow.html", "HudIcon.js", "RegraLote.js"):
        shutil.copyfile(root / "patches" / name, dst / name)
    sell_css = (root / "patches/AutoSellWindow.css").read_text(encoding="utf-8")
    store_css = (root / "patches/AutoStoreWindow.css").read_text(encoding="utf-8")
    (dst / "AutoStoreWindow.css").write_text(
        sell_css.replace("#AutoSellWindow", "#AutoStoreWindow") + "\n" + store_css, encoding="utf-8", newline="\n")

    path = rb / "src/Engine/MapEngine.js"
    s = path.read_text(encoding="utf-8")
    s = _insert(s, "import CashShopIcon from 'UI/Components/CashShopIcon/CashShopIcon.js';",
                "\nimport AutoSellWindow from 'UI/Components/AutoSellWindow/AutoSellWindow.js';",
                "UI/Components/AutoSellWindow/AutoSellWindow.js'", "MapEngine.js (import)")
    s = s.replace("import AutoSellWindow from 'UI/Components/AutoSellWindow/AutoSellWindow.js';",
                  "import AutoSellWindow, { sellIcon } from 'UI/Components/AutoSellWindow/AutoSellWindow.js';", 1)
    s = _insert(s, "import AutoSellWindow, { sellIcon } from 'UI/Components/AutoSellWindow/AutoSellWindow.js';",
                "\nimport AutoStoreWindow, { storeIcon } from 'UI/Components/AutoSellWindow/AutoStoreWindow.js';",
                "UI/Components/AutoSellWindow/AutoStoreWindow.js'", "MapEngine.js (import store)")
    s = _insert(s, "CompanionPanel.prepare();", "\n\t\t\tAutoSellWindow.prepare();",
                "AutoSellWindow.prepare();", "MapEngine.js (prepare)")
    s = _insert(s, "AutoSellWindow.prepare();",
                "\n\t\t\tAutoStoreWindow.prepare();\n\t\t\tsellIcon.prepare();\n\t\t\tstoreIcon.prepare();",
                "AutoStoreWindow.prepare();", "MapEngine.js (prepare store)")
    s = _insert(s, "Quest.append();", "\n\t\tsellIcon.append();\n\t\tstoreIcon.append();",
                "sellIcon.append();", "MapEngine.js (append)")
    path.write_text(s, encoding="utf-8")

    path = rb / "src/UI/UIScale.js"
    s = path.read_text(encoding="utf-8")
    s = _insert(s, "\tItemInfo: TOP_LEFT,", "\n\tAutoSellWindow: TOP_LEFT,", "AutoSellWindow: TOP_LEFT", "UIScale.js")
    s = _insert(s, "\tItemInfo: TOP_LEFT,", "\n\tAutoStoreWindow: TOP_LEFT,", "AutoStoreWindow: TOP_LEFT", "UIScale.js (store)")
    s = _insert(s, "\tCashShopIcon: TOP_RIGHT,", "\n\tAutoSellIcon: TOP_RIGHT,\n\tAutoStoreIcon: TOP_RIGHT,",
                "AutoSellIcon: TOP_RIGHT", "UIScale.js (icons)")
    path.write_text(s, encoding="utf-8")

    path = rb / "src/Plugins/Ragnarok/ExtensionBridge.mjs"
    s = path.read_text(encoding="utf-8")
    s = _insert(s, "    // Any other set() is the client targeting for itself.",
                "    component('AutoSellWindow')?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));\n",
                "component('AutoSellWindow')?.setTransport", "ExtensionBridge.mjs", before=True)
    s = _insert(s, "    // Any other set() is the client targeting for itself.",
                "    component('AutoStoreWindow')?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));\n",
                "component('AutoStoreWindow')?.setTransport", "ExtensionBridge.mjs (store)", before=True)
    path.write_text(s, encoding="utf-8")

    print("installed AutoSellWindow + AutoStoreWindow (janelas e botões da HUD)")
