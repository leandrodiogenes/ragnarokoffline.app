"""Auto Caça: a janela nativa BotWindow + o ícone fixo BotIcon (o cérebro é o C++ do map-server).

O servidor é o módulo third-party/autocaca (comando @botui), compilado no map-server pelo
ro-source/build-server.sh. Aqui só o client:
  1. copia patches/BotWindow.{js,html,css} para src/UI/Components/BotWindow/;
  2. MapEngine.js: importa, faz prepare() da janela e do ícone e append() do ícone a cada
     mapa pronto (como o CacadasIcon);
  3. ExtensionBridge.mjs: entrega a ponte de pedidos (@botui -> @@reply) à janela e encaminha
     `@@event botui ...` (status ao vivo, `@bot janela`) para BotWindow.serverEvent;
  4. UIScale.js: o ícone acompanha a escala da HUD e a janela a das outras janelas.
Idempotente (guardas próprios); falha alto se uma âncora mudar. Doc: ro-source/BOT-PROJECT.md.
"""
import re
import shutil
import sys


def _insert(source, anchor, text, guard, where, before=False):
    if guard in source:
        return source
    if source.count(anchor) != 1:
        sys.exit(f"bot: anchor not unique in {where}: {anchor!r}")
    return source.replace(anchor, (text + anchor) if before else (anchor + text), 1)


def apply(root, rb):
    dst = rb / "src/UI/Components/BotWindow"
    dst.mkdir(parents=True, exist_ok=True)
    for name in ("BotWindow.js", "BotWindow.html", "BotWindow.css", "UsarNaCacada.js"):
        shutil.copyfile(root / "patches" / name, dst / name)
    # Itens que o bot usa sozinho pela lista (velocidade, buff, EXP): a mesma tabela do servidor (#1340).
    table = (root / "third-party/autocaca/files/src/map/autocaca/autocaca_itens.hpp").read_text(encoding="utf-8")
    ids = [m[1] for m in re.finditer(r"^\t\{ (\d+), ([A-Z| ]+), SC_", table, re.M) if re.search(r"VEL|BUF|EXP", m[2])]
    if len(ids) < 50:
        raise SystemExit("bot.py: autocaca_itens.hpp mudou de formato")
    (dst / "BotItens.js").write_text("/** Gerado por scripts/mochila/bot.py: itens que o Auto Caça usa sozinho. */\nexport default new Set([" + ", ".join(ids) + "]);\n", encoding="utf-8", newline="\n")

    path = rb / "src/Engine/MapEngine.js"
    s = path.read_text(encoding="utf-8")
    s = _insert(s, "import CashShopIcon from 'UI/Components/CashShopIcon/CashShopIcon.js';",
                "\nimport BotWindow, { botIcon } from 'UI/Components/BotWindow/BotWindow.js';",
                "UI/Components/BotWindow/BotWindow.js", "MapEngine.js (import)")
    s = _insert(s, "CompanionPanel.prepare();", "\n\t\t\tBotWindow.prepare();\n\t\t\tbotIcon.prepare();",
                "BotWindow.prepare();", "MapEngine.js (prepare)")
    s = _insert(s, "Quest.append();", "\n\t\tbotIcon.append();", "botIcon.append();", "MapEngine.js (append)")
    path.write_text(s, encoding="utf-8")

    path = rb / "src/Plugins/Ragnarok/ExtensionBridge.mjs"
    s = path.read_text(encoding="utf-8")
    s = _insert(s, "        Runtime.serverEvent(command, text);",
                "        if (command === 'botui') component('BotWindow')?.serverEvent?.(text);\n",
                "component('BotWindow')?.serverEvent", "ExtensionBridge.mjs (event)", before=True)
    s = _insert(s, "    // Any other set() is the client targeting for itself.",
                "    component('BotWindow')?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));\n",
                "component('BotWindow')?.setTransport", "ExtensionBridge.mjs (transport)", before=True)
    path.write_text(s, encoding="utf-8")

    path = rb / "src/UI/UIScale.js"
    s = path.read_text(encoding="utf-8")
    s = _insert(s, "\tCashShopIcon: TOP_RIGHT,", "\n\tBotIcon: TOP_RIGHT,", "BotIcon: TOP_RIGHT", "UIScale.js (icon)")
    s = _insert(s, "\tItemInfo: TOP_LEFT,", "\n\tBotWindow: TOP_LEFT,", "BotWindow: TOP_LEFT", "UIScale.js (window)")
    path.write_text(s, encoding="utf-8")

    print("installed BotWindow (janela do Auto Caça) + BotIcon")
