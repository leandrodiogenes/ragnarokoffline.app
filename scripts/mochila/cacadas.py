"""Caçadas: janela nativa (CacadasWindow) + botão flutuante (CacadasIcon).

O servidor é o mod `cacadas` (state/mods/cacadas, npc/cacadas.txt). Aqui só o
client:
  1. copia patches/CacadasWindow.{js,html,css} para src/UI/Components/CacadasWindow/;
  2. MapEngine.js: importa, faz prepare() da janela e do ícone e append() do
     ícone a cada mapa pronto (como o CashShopIcon e o BountyIcon);
  3. ExtensionBridge.mjs: entrega a ponte de pedidos (@@reply) à janela e
     encaminha os avisos `@@event cacadas ...` para CacadasWindow.serverEvent;
  4. UIScale.js: o ícone acompanha a escala da HUD (canto superior direito) e
     a janela a das outras janelas.
Idempotente (guardas próprios); falha alto se uma âncora mudar.
"""
from pathlib import Path
import shutil
import sys


def _insert_after(source, anchor, text, guard, where):
    if guard in source:
        return source, False
    if source.count(anchor) != 1:
        sys.exit(f"cacadas: anchor not unique in {where}: {anchor!r}")
    return source.replace(anchor, anchor + text, 1), True


def _insert_before(source, anchor, text, guard, where):
    if guard in source:
        return source, False
    if source.count(anchor) != 1:
        sys.exit(f"cacadas: anchor not unique in {where}: {anchor!r}")
    return source.replace(anchor, text + anchor, 1), True


def apply(root, rb):
    dst = rb / "src/UI/Components/CacadasWindow"
    dst.mkdir(parents=True, exist_ok=True)
    # janela + painel admin (+ módulo compartilhado entre os dois)
    for name in ("CacadasWindow.js", "CacadasWindow.html", "CacadasWindow.css",
                 "CacadasAdmin.js", "CacadasAdmin.html", "CacadasAdmin.css", "CacadasShared.js",
                 "CacadasArena.js", "CacadasAbates.js"):
        shutil.copyfile(root / "patches" / name, dst / name)
    # Épico 57: cartão de carta compartilhado (aba Fragmentos; o Álbum migra depois)
    tile = rb / "src/UI/Components/CartaTile"
    tile.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / "patches" / "CartaTile.js", tile / "CartaTile.js")

    # ---- MapEngine.js ----
    path = rb / "src/Engine/MapEngine.js"
    s = path.read_text(encoding="utf-8")
    s, _ = _insert_after(
        s, "import CashShopIcon from 'UI/Components/CashShopIcon/CashShopIcon.js';",
        "\nimport CacadasWindow, { cacadasIcon, cacadasTracker, cacadasMvpTracker, cacadasAdmin } from 'UI/Components/CacadasWindow/CacadasWindow.js';",
        "UI/Components/CacadasWindow/CacadasWindow.js", "MapEngine.js")
    s, _ = _insert_after(
        s, "CompanionPanel.prepare();",
        "\n\t\t\tCacadasWindow.prepare();\n\t\t\tcacadasIcon.prepare();\n\t\t\tcacadasTracker.prepare();\n\t\t\tcacadasMvpTracker.prepare();\n\t\t\tcacadasAdmin.prepare();",
        "CacadasWindow.prepare();", "MapEngine.js")
    # Épico 57: widget da Arena de MVPs (aparece sozinho no cell_game).
    s, _ = _insert_after(
        s, "import CashShopIcon from 'UI/Components/CashShopIcon/CashShopIcon.js';",
        "\nimport { cacadasArena } from 'UI/Components/CacadasWindow/CacadasWindow.js';",
        "{ cacadasArena }", "MapEngine.js")
    s, _ = _insert_after(
        s, "CompanionPanel.prepare();",
        "\n\t\t\tcacadasArena.prepare();",
        "cacadasArena.prepare();", "MapEngine.js")
    s, _ = _insert_after(
        s, "Quest.append();",
        "\n\t\tcacadasArena.mapReady();",
        "cacadasArena.mapReady();", "MapEngine.js")
    # Épico 96 (#1594): widget dos MVPs por abates (aparece sozinho nos mapas deles).
    s, _ = _insert_after(
        s, "import CashShopIcon from 'UI/Components/CashShopIcon/CashShopIcon.js';",
        "\nimport { cacadasAbates } from 'UI/Components/CacadasWindow/CacadasWindow.js';",
        "{ cacadasAbates }", "MapEngine.js")
    s, _ = _insert_after(
        s, "CompanionPanel.prepare();",
        "\n\t\t\tcacadasAbates.prepare();",
        "cacadasAbates.prepare();", "MapEngine.js")
    s, _ = _insert_after(
        s, "Quest.append();",
        "\n\t\tcacadasAbates.mapReady();",
        "cacadasAbates.mapReady();", "MapEngine.js")
    # O ícone e o rastreador voltam a cada mapa pronto (o warp desmonta tudo).
    s, _ = _insert_after(
        s, "Quest.append();",
        "\n\t\tcacadasIcon.append();\n\t\tcacadasTracker.append();\n\t\tcacadasMvpTracker.append();",
        "cacadasIcon.append();", "MapEngine.js")
    path.write_text(s, encoding="utf-8")

    # ---- ExtensionBridge.mjs ----
    path = rb / "src/Plugins/Ragnarok/ExtensionBridge.mjs"
    s = path.read_text(encoding="utf-8")
    s, _ = _insert_before(
        s, "        Runtime.serverEvent(command, text);",
        "        if (command === 'cacadas') component('CacadasWindow')?.serverEvent?.(text);\n",
        "component('CacadasWindow')?.serverEvent", "ExtensionBridge.mjs")
    s, _ = _insert_before(
        s, "    // Any other set() is the client targeting for itself.",
        "    component('CacadasWindow')?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));\n",
        "component('CacadasWindow')?.setTransport", "ExtensionBridge.mjs")
    path.write_text(s, encoding="utf-8")

    # ---- UIScale.js ----
    path = rb / "src/UI/UIScale.js"
    s = path.read_text(encoding="utf-8")
    s, _ = _insert_after(
        s, "\tCashShopIcon: TOP_RIGHT,",
        "\n\tCacadasIcon: TOP_RIGHT,",
        "CacadasIcon: TOP_RIGHT", "UIScale.js")
    s, _ = _insert_after(
        s, "\tItemInfo: TOP_LEFT,",
        "\n\tCacadasWindow: TOP_LEFT,\n\tCacadasTracker: TOP_LEFT,\n\tCacadasMvpTracker: TOP_LEFT,\n\tCacadasAdmin: TOP_LEFT,",
        "CacadasWindow: TOP_LEFT", "UIScale.js")
    s, _ = _insert_after(
        s, "\tItemInfo: TOP_LEFT,",
        "\n\tCacadasArena: TOP_LEFT,",
        "CacadasArena: TOP_LEFT", "UIScale.js")
    s, _ = _insert_after(
        s, "\tItemInfo: TOP_LEFT,",
        "\n\tCacadasAbates: TOP_LEFT,",
        "CacadasAbates: TOP_LEFT", "UIScale.js")
    path.write_text(s, encoding="utf-8")
    print("installed Cacadas window + HUD icon + tracker + admin panel")
