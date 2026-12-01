"""Auto Sell no source: a janela AutoSellWindow (o servidor segue no mod auto-sell).

  1. copia patches/AutoSellWindow.{js,html,css} para src/UI/Components/AutoSellWindow/;
  2. MapEngine.js: importa e prepara o componente;
  3. UIScale.js: âncora TOP_LEFT;
  4. ExtensionBridge.mjs: entrega a ponte de pedidos (@autosell -> @@reply).
O plugin do mod (state/mods/auto-sell/client/index.js) só põe o botão no menu
Esc e chama `__autoSellWindow.toggle()`. Doc: ro-source/LOJA-NPC-PROJECT.md §9.
Idempotente; falha alto se uma âncora mudar.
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
    for name in ("AutoSellWindow.js", "AutoSellWindow.html", "AutoSellWindow.css", "AutoStorePane.js"):
        shutil.copyfile(root / "patches" / name, dst / name)

    path = rb / "src/Engine/MapEngine.js"
    s = path.read_text(encoding="utf-8")
    s = _insert(s, "import CashShopIcon from 'UI/Components/CashShopIcon/CashShopIcon.js';",
                "\nimport AutoSellWindow from 'UI/Components/AutoSellWindow/AutoSellWindow.js';",
                "UI/Components/AutoSellWindow/AutoSellWindow.js", "MapEngine.js (import)")
    s = _insert(s, "CompanionPanel.prepare();", "\n\t\t\tAutoSellWindow.prepare();",
                "AutoSellWindow.prepare();", "MapEngine.js (prepare)")
    path.write_text(s, encoding="utf-8")

    path = rb / "src/UI/UIScale.js"
    s = path.read_text(encoding="utf-8")
    s = _insert(s, "\tItemInfo: TOP_LEFT,", "\n\tAutoSellWindow: TOP_LEFT,", "AutoSellWindow: TOP_LEFT", "UIScale.js")
    path.write_text(s, encoding="utf-8")

    path = rb / "src/Plugins/Ragnarok/ExtensionBridge.mjs"
    s = path.read_text(encoding="utf-8")
    s = _insert(s, "    // Any other set() is the client targeting for itself.",
                "    component('AutoSellWindow')?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));\n",
                "component('AutoSellWindow')?.setTransport", "ExtensionBridge.mjs", before=True)
    path.write_text(s, encoding="utf-8")

    print("installed AutoSellWindow (janela do Auto Sell no source)")
